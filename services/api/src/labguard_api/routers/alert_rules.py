"""Alert-rule endpoints (M7): lab-scoped threshold configuration.

Reads follow lab visibility; management requires lab managers. Anything
the caller may not see is 404 so rule IDs cannot probe lab membership.
Rules never carry secrets — only thresholds staff configured.
"""

import math
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from labguard_api import audit
from labguard_api.database import get_db
from labguard_api.deps import (
    CurrentUser,
    get_visible_alert_rule,
    get_visible_device,
    get_visible_lab,
    require_lab_manager,
)
from labguard_api.errors import invalid_consecutive_samples, invalid_threshold, rule_device_mismatch
from labguard_api.models import AlertMetric, AlertRule, Lab, LabMembership, Role, User
from labguard_api.schemas import (
    MAX_PRESENCE_THRESHOLD_SECONDS,
    AlertRuleIn,
    AlertRuleOut,
    AlertRulePatch,
    Page,
)

router = APIRouter(prefix="/api/v1/alert-rules", tags=["alert-rules"])

MAX_PAGE_SIZE = 100


def _check_threshold(metric: str, threshold: float) -> None:
    """Enforce the same bounds as rule creation (M7)."""
    if metric == AlertMetric.PRESENCE:
        if not 1 <= threshold <= MAX_PRESENCE_THRESHOLD_SECONDS:
            raise invalid_threshold(
                "Presence threshold must be between 1 and "
                f"{MAX_PRESENCE_THRESHOLD_SECONDS} seconds."
            )
    elif not 0 <= threshold <= 100:
        raise invalid_threshold("Percentage threshold must be between 0 and 100.")


def _scoped_rules(user: User) -> Select[tuple[AlertRule]]:
    """Rules in active labs the caller may see."""
    base = (
        select(AlertRule)
        .join(Lab, Lab.id == AlertRule.lab_id)
        .where(Lab.is_active.is_(True))
    )
    if user.role != Role.ADMIN:
        base = base.join(LabMembership, LabMembership.lab_id == Lab.id).where(
            LabMembership.user_id == user.id
        )
    return base


@router.post("", response_model=AlertRuleOut, status_code=201)
def create_rule(
    payload: AlertRuleIn,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> AlertRule:
    lab = require_lab_manager(db, user, payload.lab_id)
    device_id: uuid.UUID | None = None
    if payload.device_id is not None:
        device = get_visible_device(db, user, payload.device_id)
        if device.lab_id != lab.id:
            raise rule_device_mismatch()
        device_id = device.id
    rule = AlertRule(
        lab_id=lab.id,
        device_id=device_id,
        name=payload.name,
        metric=payload.metric,
        operator=payload.operator,
        threshold=payload.threshold,
        consecutive_samples=payload.consecutive_samples,
        severity=payload.severity,
        is_enabled=payload.is_enabled,
    )
    db.add(rule)
    db.flush()
    audit.record_audit(
        db,
        actor=user,
        action=audit.ALERT_RULE_CREATED,
        entity_type="alert_rule",
        entity_id=rule.id,
        metadata={
            "lab_id": str(lab.id),
            "name": rule.name,
            "metric": rule.metric,
            "threshold": rule.threshold,
            "severity": rule.severity,
        },
    )
    return rule


@router.get("", response_model=Page)
def list_rules(
    user: CurrentUser,
    db: Session = Depends(get_db),
    lab_id: uuid.UUID | None = None,
    is_enabled: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = _scoped_rules(user)
    if lab_id is not None:
        # A filter pointing at an invisible lab reads as a missing lab,
        # never as an empty list, so lab membership cannot be probed.
        get_visible_lab(db, user, lab_id)
        base = base.where(AlertRule.lab_id == lab_id)
    if is_enabled is not None:
        base = base.where(AlertRule.is_enabled.is_(is_enabled))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    rules = list(
        db.scalars(
            base.order_by(AlertRule.name, AlertRule.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return Page(
        items=[AlertRuleOut.model_validate(r).model_dump(mode="json") for r in rules],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.get("/{rule_id}", response_model=AlertRuleOut)
def get_rule(
    rule_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)
) -> AlertRule:
    return get_visible_alert_rule(db, user, rule_id)


@router.patch("/{rule_id}", response_model=AlertRuleOut)
def update_rule(
    rule_id: uuid.UUID,
    payload: AlertRulePatch,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> AlertRule:
    rule = get_visible_alert_rule(db, user, rule_id)
    require_lab_manager(db, user, rule.lab_id)
    changed: list[str] = []
    if payload.name is not None and payload.name != rule.name:
        rule.name = payload.name
        changed.append("name")
    if payload.device_id is not None and payload.device_id != rule.device_id:
        device = get_visible_device(db, user, payload.device_id)
        if device.lab_id != rule.lab_id:
            raise rule_device_mismatch()
        rule.device_id = device.id
        changed.append("device_id")
    if payload.threshold is not None and payload.threshold != rule.threshold:
        _check_threshold(rule.metric, payload.threshold)
        rule.threshold = payload.threshold
        changed.append("threshold")
    if (
        payload.consecutive_samples is not None
        and payload.consecutive_samples != rule.consecutive_samples
    ):
        if rule.metric == AlertMetric.PRESENCE and payload.consecutive_samples != 1:
            raise invalid_consecutive_samples()
        rule.consecutive_samples = payload.consecutive_samples
        changed.append("consecutive_samples")
    if payload.severity is not None and payload.severity != rule.severity:
        rule.severity = payload.severity
        changed.append("severity")
    enabled_changed = False
    if payload.is_enabled is not None and payload.is_enabled != rule.is_enabled:
        rule.is_enabled = payload.is_enabled
        changed.append("is_enabled")
        enabled_changed = True
    if not changed:
        return rule
    db.flush()
    # A toggle writes the enable/disable event; any other edit writes the
    # update event. Both fire when a patch changes both at once.
    if enabled_changed:
        audit.record_audit(
            db,
            actor=user,
            action=audit.ALERT_RULE_ENABLED if rule.is_enabled else audit.ALERT_RULE_DISABLED,
            entity_type="alert_rule",
            entity_id=rule.id,
            metadata={
                "lab_id": str(rule.lab_id),
                "rule_id": str(rule.id),
                "name": rule.name,
                "state": "enabled" if rule.is_enabled else "disabled",
            },
        )
    if [field for field in changed if field != "is_enabled"]:
        audit.record_audit(
            db,
            actor=user,
            action=audit.ALERT_RULE_UPDATED,
            entity_type="alert_rule",
            entity_id=rule.id,
            metadata={
                "lab_id": str(rule.lab_id),
                "rule_id": str(rule.id),
                "name": rule.name,
                "changed": [field for field in changed if field != "is_enabled"],
            },
        )
    return rule
