"""Incident CSV export (M8.2): authorized, filtered, safely escaped.

Reads follow the same lab visibility as ``GET /api/v1/incidents``: members
(including viewers) may export incidents in labs they see; anything else is
404-masked so exports cannot probe membership. Exports write no audit rows.
No new migration, no new model, no new dependency (stdlib ``csv`` only).
"""

import csv
import io
import uuid
from collections.abc import Iterator
from datetime import datetime

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.database import get_db
from labguard_api.deps import CurrentUser
from labguard_api.errors import ApiError
from labguard_api.models import Incident, Lab
from labguard_api.routers.incidents import _alert_counts, _filter_incidents, _scoped_incidents
from labguard_api.throttle import export_allowed

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])

MAX_EXPORT_ROWS = 5000

COLUMNS = (
    "id",
    "lab_id",
    "lab_name",
    "title",
    "description",
    "severity",
    "state",
    "alert_count",
    "acknowledged_at",
    "acknowledged_by",
    "resolved_at",
    "resolved_by",
    "resolution_notes",
    "created_at",
    "updated_at",
)

_FORMULA_LEADERS = ("=", "+", "-", "@", "|", "%")

# Characters Excel ignores before a formula: ASCII whitespace/controls plus
# non-breaking space and zero-width no-break space padding.
_STRIP_PREFIX = " \t\r\n\x0b\x0c\xa0\ufeff"


def _cell(value: object) -> str:
    """Render one CSV cell.

    Guard against spreadsheet formula injection: text whose first visible
    character is a formula leader is single-quote prefixed (Excel/Sheets
    then treat it as text). Leading whitespace/control characters are
    inspected, not stripped, since Excel ignores them before a formula.
    Datetimes render as ISO-8601; None renders empty.
    """
    if value is None:
        return ""
    if isinstance(value, datetime):
        text = value.isoformat()
    else:
        text = str(value)
    # Any line can restart a formula in naive line-splitting consumers, so
    # every line's first visible character is inspected, not just the first.
    for line in text.splitlines() or [""]:
        if line.lstrip(_STRIP_PREFIX)[:1] in _FORMULA_LEADERS:
            return "'" + text
    return text


@router.get("/incidents.csv")
def export_incidents_csv(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
    device_id: uuid.UUID | None = None,
    state: str | None = None,
    severity: str | None = None,
) -> StreamingResponse:
    if not export_allowed(user.id):
        raise ApiError("RATE_LIMITED", "Too many exports. Slow down and try again shortly.", 429)
    base = _filter_incidents(
        _scoped_incidents(user),
        db,
        user,
        lab_id=lab_id,
        device_id=device_id,
        state=state,
        severity=severity,
    )
    incidents = list(
        db.scalars(
            base.order_by(Incident.created_at.desc(), Incident.id.desc()).limit(MAX_EXPORT_ROWS)
        )
    )
    counts = _alert_counts(db, incidents)
    lab_ids = {incident.lab_id for incident in incidents}
    lab_names = {lab.id: lab.name for lab in db.scalars(select(Lab).where(Lab.id.in_(lab_ids)))}

    def _row(incident: Incident) -> list[str]:
        return [
            _cell(incident.id),
            _cell(incident.lab_id),
            _cell(lab_names.get(incident.lab_id)),
            _cell(incident.title),
            _cell(incident.description),
            _cell(incident.severity),
            _cell(incident.state),
            _cell(counts.get(incident.id, 0)),
            _cell(incident.acknowledged_at),
            _cell(incident.acknowledged_by),
            _cell(incident.resolved_at),
            _cell(incident.resolved_by),
            _cell(incident.resolution_notes),
            _cell(incident.created_at),
            _cell(incident.updated_at),
        ]

    def _chunks() -> Iterator[str]:
        buf = io.StringIO(newline="")
        writer = csv.writer(buf, lineterminator="\r\n")
        writer.writerow(COLUMNS)
        yield buf.getvalue()
        for incident in incidents:
            buf.seek(0)
            buf.truncate()
            writer.writerow(_row(incident))
            yield buf.getvalue()

    # Streamed per-row so a max-size export never sits wholly in memory twice.
    return StreamingResponse(
        _chunks(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="incidents.csv"'},
    )
