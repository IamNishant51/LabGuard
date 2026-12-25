"""Incident endpoints (M7.4): grouping of related alerts plus lifecycle.

Reads follow lab visibility (members including viewers); creation, attachment,
acknowledgement, and resolution require lab operators. Anything the caller
may not see is 404 so incident/alert IDs cannot probe lab membership.
Incident bodies carry only staff-supplied labels and lifecycle stamps —
never secrets. All writes in one request share the request transaction, so
creation (incident + links + audit) is all-or-nothing.
"""

import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Select, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from labguard_api import audit
from labguard_api.database import get_db
from labguard_api.deps import (
    CurrentUser,
    get_visible_alert,
    get_visible_device,
    get_visible_incident,
    get_visible_lab,
    require_lab_operator,
)
from labguard_api.errors import (
    alert_not_found,
    already_attached,
    invalid_filter,
    invalid_transition,
)
from labguard_api.models import (
    Alert,
    AlertState,
    Incident,
    IncidentAlert,
    Lab,
    LabMembership,
    Role,
    Severity,
    User,
)
from labguard_api.schemas import (
    AlertOut,
    IncidentAlertIn,
    IncidentDetailOut,
    IncidentIn,
    IncidentOut,
    IncidentPatch,
    Page,
    ResolveIn,
)

router = APIRouter(prefix="/api/v1/incidents", tags=["incidents"])

MAX_PAGE_SIZE = 100
MAX_DETAIL_ALERTS = 500


def _scoped_incidents(user: User) -> Select[tuple[Incident]]:
    """Incidents in active labs the caller may see."""
    base = select(Incident).join(Lab, Lab.id == Incident.lab_id).where(Lab.is_active.is_(True))
    if user.role != Role.ADMIN:
        base = base.join(LabMembership, LabMembership.lab_id == Lab.id).where(
            LabMembership.user_id == user.id
        )
    return base


def _detail(db: Session, incident: Incident) -> IncidentDetailOut:
    """Incident plus attached alerts, oldest attachment first (bounded)."""
    alerts = list(
        db.scalars(
            select(Alert)
            .join(IncidentAlert, IncidentAlert.alert_id == Alert.id)
            .where(IncidentAlert.incident_id == incident.id)
            .order_by(IncidentAlert.created_at.asc(), Alert.id.asc())
            .limit(MAX_DETAIL_ALERTS)
        )
    )
    out = IncidentDetailOut.model_validate(incident)
    out.alert_count = len(alerts)
    out.alerts = [AlertOut.model_validate(a) for a in alerts]
    return out


def _filter_incidents(
    base: Select[tuple[Incident]],
    db: Session,
    user: User,
    lab_id: uuid.UUID | None = None,
    device_id: uuid.UUID | None = None,
    state: str | None = None,
    severity: str | None = None,
) -> Select[tuple[Incident]]:
    """Apply list/export filters. Invisible filter targets read as missing
    (never empty), and bad enum values are 422 — shared by list and CSV."""
    if lab_id is not None:
        get_visible_lab(db, user, lab_id)
        base = base.where(Incident.lab_id == lab_id)
    if device_id is not None:
        get_visible_device(db, user, device_id)
        linked = (
            select(IncidentAlert.id)
            .select_from(IncidentAlert)
            .join(Alert, Alert.id == IncidentAlert.alert_id)
            .where(
                IncidentAlert.incident_id == Incident.id,
                Alert.device_id == device_id,
            )
            .exists()
        )
        base = base.where(linked)
    if state is not None:
        if state not in AlertState.ALL:
            raise invalid_filter(
                f"Query parameter 'state' must be one of {', '.join(AlertState.ALL)}."
            )
        base = base.where(Incident.state == state)
    if severity is not None:
        if severity not in Severity.ALL:
            raise invalid_filter(
                f"Query parameter 'severity' must be one of {', '.join(Severity.ALL)}."
            )
        base = base.where(Incident.severity == severity)
    return base


def _alert_counts(db: Session, incidents: list[Incident]) -> dict[uuid.UUID, int]:
    """Attached-alert totals for one page via a single GROUP BY."""
    if not incidents:
        return {}
    rows = db.execute(
        select(IncidentAlert.incident_id, func.count())
        .where(IncidentAlert.incident_id.in_([incident.id for incident in incidents]))
        .group_by(IncidentAlert.incident_id)
    ).all()
    return {row[0]: row[1] for row in rows}


def _other_active_links(
    db: Session, alert_ids: list[uuid.UUID], exclude: uuid.UUID
) -> set[uuid.UUID]:
    if not alert_ids:
        return set()
    rows = db.scalars(
        select(IncidentAlert.alert_id)
        .join(Incident, Incident.id == IncidentAlert.incident_id)
        .where(
            IncidentAlert.alert_id.in_(alert_ids),
            IncidentAlert.incident_id != exclude,
            Incident.state.in_(AlertState.ACTIVE),
        )
    )
    return set(rows)


def _link(db: Session, incident: Incident, alert: Alert) -> None:
    """Attach one alert; duplicate pairs roll back to already_attached."""
    try:
        with db.begin_nested():
            db.add(IncidentAlert(incident_id=incident.id, alert_id=alert.id))
            db.flush()
    except IntegrityError:
        raise already_attached()


def _resolve_alerts(db: Session, lab_id: uuid.UUID, alert_ids: list[uuid.UUID]) -> list[Alert]:
    """Load same-lab alerts or 404 (cross-lab reads as missing, never empty)."""
    if len(set(alert_ids)) != len(alert_ids):
        raise already_attached()
    loaded = list(db.scalars(select(Alert).where(Alert.id.in_(alert_ids))))
    by_id = {alert.id: alert for alert in loaded}
    alerts: list[Alert] = []
    for alert_id in alert_ids:
        alert = by_id.get(alert_id)
        if alert is None or alert.lab_id != lab_id:
            raise alert_not_found()
        alerts.append(alert)
    return alerts


@router.post("", response_model=IncidentDetailOut, status_code=201)
def create_incident(
    payload: IncidentIn,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> IncidentDetailOut:
    lab = require_lab_operator(db, user, payload.lab_id)
    alerts = _resolve_alerts(db, lab.id, payload.alert_ids)
    if _other_active_links(db, payload.alert_ids, exclude=uuid.UUID(int=0)):
        raise already_attached()
    incident = Incident(
        lab_id=lab.id,
        title=payload.title,
        description=payload.description,
        severity=payload.severity,
    )
    db.add(incident)
    db.flush()
    for alert in alerts:
        _link(db, incident, alert)
    audit.record_audit(
        db,
        actor=user,
        action=audit.INCIDENT_CREATED,
        entity_type="incident",
        entity_id=incident.id,
        metadata={
            "lab_id": str(lab.id),
            "incident_id": str(incident.id),
            "title": incident.title,
            "severity": incident.severity,
            "state": incident.state,
        },
    )
    for alert in alerts:
        audit.record_audit(
            db,
            actor=user,
            action=audit.INCIDENT_ALERT_ATTACHED,
            entity_type="incident",
            entity_id=incident.id,
            metadata={
                "lab_id": str(lab.id),
                "incident_id": str(incident.id),
                "alert_id": str(alert.id),
            },
        )
    return _detail(db, incident)


@router.get("", response_model=Page)
def list_incidents(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
    device_id: uuid.UUID | None = None,
    state: str | None = None,
    severity: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = _filter_incidents(
        _scoped_incidents(user),
        db,
        user,
        lab_id=lab_id,
        device_id=device_id,
        state=state,
        severity=severity,
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    incidents = list(
        db.scalars(
            base.order_by(Incident.created_at.desc(), Incident.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    counts = _alert_counts(db, incidents)
    items = []
    for incident in incidents:
        item = IncidentOut.model_validate(incident)
        item.alert_count = counts.get(incident.id, 0)
        items.append(item.model_dump(mode="json"))
    return Page(items=items, page=page, page_size=page_size, total=total)


@router.get("/{incident_id}", response_model=IncidentDetailOut)
def get_incident(
    incident_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)
) -> IncidentDetailOut:
    return _detail(db, get_visible_incident(db, user, incident_id))


@router.post("/{incident_id}/alerts", response_model=IncidentDetailOut)
def attach_alert(
    incident_id: uuid.UUID,
    payload: IncidentAlertIn,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> IncidentDetailOut:
    incident = get_visible_incident(db, user, incident_id)
    require_lab_operator(db, user, incident.lab_id)
    if incident.state not in AlertState.ACTIVE:
        raise invalid_transition("Alerts can only be attached to an open or acknowledged incident.")
    # The alert itself must be visible; a same-lab check follows so a
    # cross-lab alert reads as missing rather than forbidden.
    alert = get_visible_alert(db, user, payload.alert_id)
    if alert.lab_id != incident.lab_id:
        raise alert_not_found()
    existing = db.scalar(
        select(IncidentAlert.id).where(
            IncidentAlert.incident_id == incident.id,
            IncidentAlert.alert_id == alert.id,
        )
    )
    if existing is not None:
        raise already_attached()
    if _other_active_links(db, [alert.id], exclude=incident.id):
        raise already_attached()
    _link(db, incident, alert)
    audit.record_audit(
        db,
        actor=user,
        action=audit.INCIDENT_ALERT_ATTACHED,
        entity_type="incident",
        entity_id=incident.id,
        metadata={
            "lab_id": str(incident.lab_id),
            "incident_id": str(incident.id),
            "alert_id": str(alert.id),
        },
    )
    return _detail(db, incident)


@router.patch("/{incident_id}", response_model=IncidentDetailOut)
def update_incident(
    incident_id: uuid.UUID,
    payload: IncidentPatch,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> IncidentDetailOut:
    """Edit title/description/severity. No-op patches return unchanged, no audit."""
    incident = get_visible_incident(db, user, incident_id)
    require_lab_operator(db, user, incident.lab_id)
    changed: list[str] = []
    if payload.title is not None and payload.title != incident.title:
        incident.title = payload.title
        changed.append("title")
    # `None` is both "omitted" and "clear to null" for description, so
    # explicit presence decides: only fields_set entries are writes.
    if "description" in payload.model_fields_set and payload.description != incident.description:
        incident.description = payload.description
        changed.append("description")
    if payload.severity is not None and payload.severity != incident.severity:
        incident.severity = payload.severity
        changed.append("severity")
    if not changed:
        return _detail(db, incident)
    db.flush()
    audit.record_audit(
        db,
        actor=user,
        action=audit.INCIDENT_UPDATED,
        entity_type="incident",
        entity_id=incident.id,
        metadata={
            "lab_id": str(incident.lab_id),
            "incident_id": str(incident.id),
            "title": incident.title,
            "severity": incident.severity,
            "changed": changed,
        },
    )
    return _detail(db, incident)


@router.post("/{incident_id}/acknowledge", response_model=IncidentDetailOut)
def acknowledge(
    incident_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)
) -> IncidentDetailOut:
    incident = get_visible_incident(db, user, incident_id)
    require_lab_operator(db, user, incident.lab_id)
    if incident.state != AlertState.OPEN:
        raise invalid_transition("Only an open incident can be acknowledged.")
    now = datetime.now(timezone.utc)
    incident.state = AlertState.ACKNOWLEDGED
    incident.acknowledged_at = now
    incident.acknowledged_by = user.id
    db.flush()
    audit.record_audit(
        db,
        actor=user,
        action=audit.INCIDENT_ACKNOWLEDGED,
        entity_type="incident",
        entity_id=incident.id,
        metadata={
            "lab_id": str(incident.lab_id),
            "incident_id": str(incident.id),
            "state": incident.state,
        },
    )
    return _detail(db, incident)


@router.post("/{incident_id}/resolve", response_model=IncidentDetailOut)
def resolve(
    incident_id: uuid.UUID,
    user: CurrentUser,
    db: Session = Depends(get_db),
    payload: ResolveIn | None = None,
) -> IncidentDetailOut:
    """Manual resolve: stamps the operator (no automatic mechanism exists)."""
    incident = get_visible_incident(db, user, incident_id)
    require_lab_operator(db, user, incident.lab_id)
    if incident.state not in (AlertState.OPEN, AlertState.ACKNOWLEDGED):
        raise invalid_transition("Only an open or acknowledged incident can be resolved.")
    now = datetime.now(timezone.utc)
    incident.state = AlertState.RESOLVED
    incident.resolved_at = now
    incident.resolved_by = user.id
    if payload is not None:
        incident.resolution_notes = payload.resolution_notes
    db.flush()
    audit.record_audit(
        db,
        actor=user,
        action=audit.INCIDENT_RESOLVED,
        entity_type="incident",
        entity_id=incident.id,
        metadata={
            "lab_id": str(incident.lab_id),
            "incident_id": str(incident.id),
            "state": incident.state,
        },
    )
    return _detail(db, incident)
