"""Alert endpoints (M7.3): reads, acknowledgement, manual resolve, sweep.

Reads follow lab visibility; mutations require lab operators. Anything the
caller may not see is 404 so alert IDs cannot probe lab membership. Alert
bodies carry only thresholds and lifecycle stamps — never secrets.
"""

import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from labguard_api import audit
from labguard_api.database import get_db
from labguard_api.deps import (
    CurrentUser,
    get_visible_alert,
    get_visible_alert_rule,
    get_visible_device,
    get_visible_lab,
    require_lab_operator,
)
from labguard_api.errors import forbidden, invalid_filter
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
from labguard_api.schemas import AlertOut, Page, PresenceSweepOut
from labguard_api.services.alert_evaluator import (
    acknowledge_alert,
    resolve_alert,
    sweep_presence,
)

router = APIRouter(prefix="/api/v1/alerts", tags=["alerts"])

MAX_PAGE_SIZE = 100


def _scoped_alerts(user: User) -> Select[tuple[Alert]]:
    """Alerts in active labs the caller may see."""
    base = select(Alert).join(Lab, Lab.id == Alert.lab_id).where(Lab.is_active.is_(True))
    if user.role != Role.ADMIN:
        base = base.join(LabMembership, LabMembership.lab_id == Lab.id).where(
            LabMembership.user_id == user.id
        )
    return base


@router.post("/presence-sweep", response_model=PresenceSweepOut)
def run_presence_sweep(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
) -> PresenceSweepOut:
    """Evaluate presence rules for devices that may have gone quiet (M7.3).

    A scoped sweep needs lab-operator rights on that lab; an unscoped sweep
    is global-admin-only. This is the documented invocation path until a
    scheduler exists: an operator (or a future scheduled process holding an
    admin session) calls it periodically. Bounded to MAX_SWEEP_DEVICES per
    run; automatic transitions write no audit rows.
    """
    now = datetime.now(timezone.utc)
    if lab_id is not None:
        lab = get_visible_lab(db, user, lab_id)
        require_lab_operator(db, user, lab.id)
    else:
        lab = None
        if user.role != Role.ADMIN:
            raise forbidden("Only administrators may sweep every lab.")
    result = sweep_presence(db, now, lab_id=lab.id if lab is not None else None)
    return PresenceSweepOut(**result)


@router.get("", response_model=Page)
def list_alerts(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
    device_id: uuid.UUID | None = None,
    rule_id: uuid.UUID | None = None,
    state: str | None = None,
    severity: str | None = None,
    unattached: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = _scoped_alerts(user)
    if lab_id is not None:
        # Filters pointing at invisible resources read as missing, never as
        # empty lists, so membership cannot be probed.
        get_visible_lab(db, user, lab_id)
        base = base.where(Alert.lab_id == lab_id)
    if device_id is not None:
        get_visible_device(db, user, device_id)
        base = base.where(Alert.device_id == device_id)
    if rule_id is not None:
        get_visible_alert_rule(db, user, rule_id)
        base = base.where(Alert.rule_id == rule_id)
    if state is not None:
        if state not in AlertState.ALL:
            raise invalid_filter(
                f"Query parameter 'state' must be one of {', '.join(AlertState.ALL)}."
            )
        base = base.where(Alert.state == state)
    if severity is not None:
        if severity not in Severity.ALL:
            raise invalid_filter(
                f"Query parameter 'severity' must be one of {', '.join(Severity.ALL)}."
            )
        base = base.where(Alert.severity == severity)
    if unattached:
        active_link = (
            select(IncidentAlert.id)
            .join(Incident, Incident.id == IncidentAlert.incident_id)
            .where(
                IncidentAlert.alert_id == Alert.id,
                Incident.state.in_(AlertState.ACTIVE),
            )
            .exists()
        )
        base = base.where(~active_link)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    alerts = list(
        db.scalars(
            base.order_by(Alert.opened_at.desc(), Alert.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return Page(
        items=[AlertOut.model_validate(a).model_dump(mode="json") for a in alerts],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.get("/{alert_id}", response_model=AlertOut)
def get_alert(alert_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)) -> Alert:
    return get_visible_alert(db, user, alert_id)


@router.post("/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge(alert_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)) -> Alert:
    alert = get_visible_alert(db, user, alert_id)
    require_lab_operator(db, user, alert.lab_id)
    acknowledge_alert(db, alert, user.id, datetime.now(timezone.utc))
    audit.record_audit(
        db,
        actor=user,
        action=audit.ALERT_ACKNOWLEDGED,
        entity_type="alert",
        entity_id=alert.id,
        metadata={
            "lab_id": str(alert.lab_id),
            "alert_id": str(alert.id),
            "rule_id": str(alert.rule_id),
            "state": alert.state,
        },
    )
    return alert


@router.post("/{alert_id}/resolve", response_model=AlertOut)
def resolve(alert_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)) -> Alert:
    """Manual resolve: stamps the operator, unlike automatic recovery.

    Automatic telemetry/presence recovery sets ``resolved_by`` NULL; this
    endpoint sets the acting user, so the driver of every resolution stays
    distinguishable in the row.
    """
    alert = get_visible_alert(db, user, alert_id)
    require_lab_operator(db, user, alert.lab_id)
    resolve_alert(db, alert, user.id, datetime.now(timezone.utc))
    audit.record_audit(
        db,
        actor=user,
        action=audit.ALERT_RESOLVED,
        entity_type="alert",
        entity_id=alert.id,
        metadata={
            "lab_id": str(alert.lab_id),
            "alert_id": str(alert.id),
            "rule_id": str(alert.rule_id),
            "state": alert.state,
        },
    )
    return alert
