"""Operational summary (M8.3): exact counts for the dashboard overview.

One bounded request replaces the dashboard's per-state count fan-out.
Presence buckets reuse the ADR-010 display thresholds (online ≤120 s,
stale ≤600 s); they are display conveniences computed here from
server-recorded ``last_seen_at`` — the same values the web app derives
client-side. Reads follow member visibility (masked 404s); no audit rows.
No new migration, no new model.
"""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from labguard_api.database import get_db
from labguard_api.deps import CurrentUser, get_visible_lab
from labguard_api.models import Alert, Device, Incident, Lab, LabMembership, Role
from labguard_api.routers.alerts import _scoped_alerts
from labguard_api.routers.incidents import _scoped_incidents

router = APIRouter(prefix="/api/v1/dashboard", tags=["dashboard"])

# Display thresholds (seconds), mirroring status.ts so grep finds one name.
ONLINE_WITHIN_SECONDS = 120
STALE_WITHIN_SECONDS = 600


class PresenceCounts(BaseModel):
    total: int
    never_seen: int
    online: int
    stale: int
    offline: int


class StateCounts(BaseModel):
    open: int = 0
    acknowledged: int = 0
    resolved: int = 0


class SummaryOut(BaseModel):
    lab_id: uuid.UUID | None
    devices: PresenceCounts
    alerts: StateCounts
    incidents: StateCounts


def _as_utc(value: datetime) -> datetime:
    """Naive stored timestamps read as UTC (mirrors the alert evaluator)."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _state_counts(
    db: Session, scoped: Select[tuple[Alert]] | Select[tuple[Incident]]
) -> StateCounts:
    """Count rows per state via one GROUP BY over the scoped subquery."""
    sub = scoped.subquery()
    rows = db.execute(select(sub.c.state, func.count()).group_by(sub.c.state)).all()
    counts = StateCounts()
    for state, total in rows:
        if state in ("open", "acknowledged", "resolved"):
            setattr(counts, state, total)
    return counts


@router.get("/summary", response_model=SummaryOut)
def get_summary(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
) -> SummaryOut:
    if lab_id is not None:
        get_visible_lab(db, user, lab_id)
    now = datetime.now(timezone.utc)

    devices_q = (
        select(Device.last_seen_at)
        .join(Lab, Lab.id == Device.lab_id)
        .where(Lab.is_active.is_(True), Device.is_active.is_(True))
    )
    alerts_q = _scoped_alerts(user)
    incidents_q = _scoped_incidents(user)
    if user.role != Role.ADMIN:
        devices_q = devices_q.join(LabMembership, LabMembership.lab_id == Lab.id).where(
            LabMembership.user_id == user.id
        )
    if lab_id is not None:
        devices_q = devices_q.where(Device.lab_id == lab_id)
        alerts_q = alerts_q.where(Alert.lab_id == lab_id)
        incidents_q = incidents_q.where(Incident.lab_id == lab_id)

    seen_at = list(db.scalars(devices_q))
    presence = PresenceCounts(total=len(seen_at), never_seen=0, online=0, stale=0, offline=0)
    for stamp in seen_at:
        if stamp is None:
            presence.never_seen += 1
            continue
        age = (now - _as_utc(stamp)).total_seconds()
        if age <= ONLINE_WITHIN_SECONDS:
            presence.online += 1
        elif age <= STALE_WITHIN_SECONDS:
            presence.stale += 1
        else:
            presence.offline += 1

    return SummaryOut(
        lab_id=lab_id,
        devices=presence,
        alerts=_state_counts(db, alerts_q),
        incidents=_state_counts(db, incidents_q),
    )
