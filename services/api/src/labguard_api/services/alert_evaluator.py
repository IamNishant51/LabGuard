"""Alert evaluation service (M7.3): telemetry rules, presence rules, lifecycle.

Split deliberately: pure functions (``breaches``, ``consecutive_breach``,
``presence_breached``) carry the deterministic semantics and are unit-tested
without a database; the ``evaluate_*`` functions apply them with bounded
queries. Evaluation windows are tiny — at most 10 metric rows per rule
(the schema caps ``consecutive_samples`` at 10) — served by the
``(device_id, recorded_at)``
index from migration 0003, so no new migration.

Semantics (see ADR-011):
- Only the ``gt`` operator exists in the M7 schema; anything else is a
  programmer error and raises instead of silently evaluating.
- A sample breaches only when its value is finite and ``value > threshold``.
  Missing (NULL) or non-finite values break a consecutive sequence — they
  are never counted as zero and never counted as breaches.
- ``triggered_value`` records what fired the alert and is never rewritten
  by recovery; resolution only stamps ``resolved_at``.
- Automatic open/resolve transitions write no audit rows (heartbeats must
  not flood the log); only human acknowledge/resolve are audited.
"""

import math
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from labguard_api.errors import invalid_transition
from labguard_api.models import (
    Alert,
    AlertMetric,
    AlertOperator,
    AlertRule,
    AlertState,
    Device,
    Lab,
    Metric,
    MetricVolume,
)

# Upper bound on devices evaluated by one presence sweep (mirrors the M6
# client inventory cap: diploma-scale fleets fit; larger fleets page sweeps
# per lab instead of growing one transaction).
MAX_SWEEP_DEVICES = 2000


def _as_utc(moment: datetime) -> datetime:
    """Normalize a stored timestamp to tz-aware UTC (SQLite drops offsets)."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=timezone.utc)
    return moment


def breaches(operator: str, value: float | None, threshold: float) -> bool:
    """Return True iff one sample violates the rule (pure, total function).

    ``None`` and non-finite values never breach — they are missing data,
    not zero, and the caller treats a non-breach as a sequence break.
    """
    if value is None or not math.isfinite(value) or not math.isfinite(threshold):
        return False
    if operator == AlertOperator.GT:
        return value > threshold
    raise ValueError(f"Unsupported alert operator: {operator!r}.")


def consecutive_breach(
    newest_first: list[float | None],
    operator: str,
    threshold: float,
    required: int,
) -> tuple[bool, float | None]:
    """Check the newest-first sample window for ``required`` consecutive breaches.

    Returns ``(breached, triggered_value)`` where the value is the latest
    (newest) breaching sample. Any non-breach — including missing data —
    resets the run, so only a leading run of ``required`` counts.
    """
    count = 0
    for value in newest_first:
        if not breaches(operator, value, threshold):
            break
        count += 1
        if count >= required:
            newest = newest_first[0]
            if newest is None or not math.isfinite(newest):
                raise RuntimeError("breach sequence returned a non-finite newest value")
            return True, newest
    return False, None


def metric_value(row: Metric, metric: str) -> float | None:
    """Extract the watched reading from a stored heartbeat row."""
    if metric == AlertMetric.CPU:
        return row.cpu_percent
    if metric == AlertMetric.MEMORY:
        return row.memory_percent
    if metric == AlertMetric.DISK:
        return row.disk_percent
    raise ValueError(f"Not a telemetry metric: {metric!r}.")


def presence_breached(
    last_seen_at: datetime | None, threshold_seconds: float, now: datetime
) -> tuple[bool, float | None]:
    """Presence condition (pure): breached when heartbeat age exceeds threshold.

    A device that never reported has no age — it counts as breached with no
    triggering value (an enrolled-but-silent PC is exactly what presence
    rules watch for). Comparison is strict ``>`` so a fresh heartbeat at
    exactly the threshold still counts as reporting.
    """
    if last_seen_at is None:
        return True, None
    age = (_as_utc(now) - _as_utc(last_seen_at)).total_seconds()
    if age > threshold_seconds:
        return True, age
    return False, None


def find_active_alert(db: Session, rule_id: uuid.UUID, device_id: uuid.UUID) -> Alert | None:
    """The single OPEN/ACKNOWLEDGED alert for a rule+device, if any."""
    return db.scalar(
        select(Alert).where(
            Alert.rule_id == rule_id,
            Alert.device_id == device_id,
            Alert.state.in_(AlertState.ACTIVE),
        )
    )


def _open_alert(
    db: Session,
    rule: AlertRule,
    device: Device,
    triggered_value: float | None,
    now: datetime,
) -> Alert:
    """Insert an OPEN alert; a lost insert race returns the existing row.

    The partial unique index ``uq_alerts_rule_device_active`` is the
    authoritative guard. On ``IntegrityError`` the savepoint rolls back and
    the winner's row is returned, so concurrent evaluation never duplicates
    an active alert and never fails the surrounding transaction.
    """
    alert = Alert(
        rule_id=rule.id,
        lab_id=device.lab_id,
        device_id=device.id,
        triggered_value=triggered_value,
        threshold=rule.threshold,
        severity=rule.severity,
        state=AlertState.OPEN,
        opened_at=now,
    )
    db.add(alert)
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError:
        existing = find_active_alert(db, rule.id, device.id)
        if existing is None:  # pragma: no cover - index says one exists
            raise
        return existing
    return alert


def _resolve_alert(db: Session, alert: Alert, now: datetime) -> Alert:
    """Transition OPEN/ACKNOWLEDGED to RESOLVED as the automatic recovery."""
    alert.state = AlertState.RESOLVED
    alert.resolved_at = now
    alert.resolved_by = None  # NULL driver = evaluation, not a human
    db.flush()
    return alert


def _recent_values(
    db: Session, device_id: uuid.UUID, metric: str, limit: int
) -> list[float | None]:
    """Newest-first watched readings, bounded to ``limit`` rows (<= 10)."""
    if metric == AlertMetric.DISK:
        # Agents send disk usage per volume with top-level disk_percent = None;
        # fall back to the fullest volume on that heartbeat so disk rules fire.
        stmt = (
            select(func.coalesce(func.max(Metric.disk_percent), func.max(MetricVolume.disk_percent)))
            .outerjoin(MetricVolume, MetricVolume.metric_id == Metric.id)
            .where(Metric.device_id == device_id)
            .group_by(Metric.id, Metric.recorded_at)
            .order_by(Metric.recorded_at.desc(), Metric.id.desc())
            .limit(limit)
        )
        return list(db.scalars(stmt))
    column = {
        AlertMetric.CPU: Metric.cpu_percent,
        AlertMetric.MEMORY: Metric.memory_percent,
    }[metric]
    return list(
        db.scalars(
            select(column)
            .where(Metric.device_id == device_id)
            .order_by(Metric.recorded_at.desc(), Metric.id.desc())
            .limit(limit)
        )
    )


def _device_rules(db: Session, device: Device, metrics: tuple[str, ...]) -> list[AlertRule]:
    """Enabled rules watching this device: lab-wide or device-scoped."""
    return list(
        db.scalars(
            select(AlertRule)
            .where(
                AlertRule.lab_id == device.lab_id,
                AlertRule.is_enabled.is_(True),
                AlertRule.metric.in_(metrics),
                or_(
                    AlertRule.device_id.is_(None),
                    AlertRule.device_id == device.id,
                ),
            )
            .order_by(AlertRule.name, AlertRule.id)
        )
    )


def evaluate_telemetry_rule(
    db: Session,
    rule: AlertRule,
    device: Device,
    now: datetime,
    active_alerts: dict[uuid.UUID, Alert] | None = None,
) -> Alert | None:
    """Evaluate one telemetry rule for one device; return the alert iff its
    state changed (opened or auto-resolved), else None."""
    values = _recent_values(db, device.id, rule.metric, rule.consecutive_samples)
    breached, triggered = consecutive_breach(
        values, rule.operator, rule.threshold, rule.consecutive_samples
    )
    active = (
        find_active_alert(db, rule.id, device.id)
        if active_alerts is None
        else active_alerts.get(rule.id)
    )
    if breached:
        if active is not None:
            return None  # sustained breach keeps the single OPEN alert
        return _open_alert(db, rule, device, triggered, now)
    if active is not None:
        return _resolve_alert(db, active, now)
    return None


def evaluate_presence_rule(
    db: Session,
    rule: AlertRule,
    device: Device,
    now: datetime,
    active_alerts: dict[uuid.UUID, Alert] | None = None,
) -> Alert | None:
    """Evaluate one presence rule for one device (no sample window)."""
    breached, age = presence_breached(device.last_seen_at, rule.threshold, now)
    active = (
        find_active_alert(db, rule.id, device.id)
        if active_alerts is None
        else active_alerts.get(rule.id)
    )
    if breached:
        if active is not None:
            return None
        return _open_alert(db, rule, device, age, now)
    if active is not None:
        return _resolve_alert(db, active, now)
    return None


def _active_alert_map(
    db: Session, device_id: uuid.UUID, rule_ids: list[uuid.UUID]
) -> dict[uuid.UUID, Alert]:
    if not rule_ids:
        return {}
    alerts = db.scalars(
        select(Alert).where(
            Alert.device_id == device_id,
            Alert.rule_id.in_(rule_ids),
            Alert.state.in_(AlertState.ACTIVE),
        )
    )
    return {alert.rule_id: alert for alert in alerts}


def evaluate_device_telemetry(
    db: Session,
    device: Device,
    now: datetime,
    rules: list[AlertRule] | None = None,
    active_alerts: dict[uuid.UUID, Alert] | None = None,
) -> list[Alert]:
    """Evaluate every enabled telemetry rule watching this device."""
    if not device.is_active:
        return []
    selected_rules = rules if rules is not None else _device_rules(
        db, device, (AlertMetric.CPU, AlertMetric.MEMORY, AlertMetric.DISK)
    )
    selected_alerts = (
        _active_alert_map(db, device.id, [rule.id for rule in selected_rules])
        if active_alerts is None
        else active_alerts
    )
    changed: list[Alert] = []
    for rule in selected_rules:
        alert = evaluate_telemetry_rule(db, rule, device, now, selected_alerts)
        if alert is not None:
            changed.append(alert)
    return changed


def evaluate_device_presence(
    db: Session,
    device: Device,
    now: datetime,
    rules: list[AlertRule] | None = None,
    active_alerts: dict[uuid.UUID, Alert] | None = None,
) -> list[Alert]:
    """Evaluate every enabled presence rule watching this device."""
    if not device.is_active:
        return []
    selected_rules = rules if rules is not None else _device_rules(db, device, (AlertMetric.PRESENCE,))
    selected_alerts = (
        _active_alert_map(db, device.id, [rule.id for rule in selected_rules])
        if active_alerts is None
        else active_alerts
    )
    changed: list[Alert] = []
    for rule in selected_rules:
        alert = evaluate_presence_rule(db, rule, device, now, selected_alerts)
        if alert is not None:
            changed.append(alert)
    return changed


def sweep_presence(
    db: Session,
    now: datetime,
    lab_id: uuid.UUID | None = None,
    limit: int = MAX_SWEEP_DEVICES,
) -> dict[str, int]:
    """Evaluate presence rules for devices that may have gone quiet.

    Heartbeats cannot open a presence alert — a device going offline sends
    nothing — so the presence loop (or an operator) invokes this sweep. It
    scans active devices in active labs, opens alerts for newly quiet ones,
    and resolves alerts whose devices reported recently. Bounded to
    ``limit`` devices per run; returns counts, never alert bodies.
    """
    devices_stmt = (
        select(Device)
        .join(Lab, Lab.id == Device.lab_id)
        .where(Device.is_active.is_(True), Lab.is_active.is_(True))
        .order_by(Device.id)
        .limit(limit + 1)
    )
    if lab_id is not None:
        devices_stmt = devices_stmt.where(Device.lab_id == lab_id)
    devices = list(db.scalars(devices_stmt))[:limit]
    if not devices:
        return {"evaluated_devices": 0, "opened": 0, "resolved": 0}

    device_ids = [device.id for device in devices]
    lab_ids = {device.lab_id for device in devices}
    rules = list(
        db.scalars(
            select(AlertRule).where(
                AlertRule.lab_id.in_(lab_ids),
                AlertRule.is_enabled.is_(True),
                AlertRule.metric == AlertMetric.PRESENCE,
                or_(
                    AlertRule.device_id.is_(None),
                    AlertRule.device_id.in_(device_ids),
                ),
            )
        )
    )
    rules_by_device: dict[uuid.UUID, list[AlertRule]] = {device_id: [] for device_id in device_ids}
    for rule in rules:
        # A sweep can span several labs; a lab-wide rule covers only its own lab.
        for device in devices:
            if device.lab_id == rule.lab_id and rule.device_id in (None, device.id):
                rules_by_device[device.id].append(rule)

    active_alerts = list(
        db.scalars(
            select(Alert).where(
                Alert.device_id.in_(device_ids),
                Alert.rule_id.in_([rule.id for rule in rules]),
                Alert.state.in_(AlertState.ACTIVE),
            )
        )
    )
    active_by_device: dict[uuid.UUID, dict[uuid.UUID, Alert]] = {device_id: {} for device_id in device_ids}
    for alert in active_alerts:
        active_by_device[alert.device_id][alert.rule_id] = alert

    opened = resolved = 0
    for device in devices:
        for alert in evaluate_device_presence(
            db,
            device,
            now,
            rules=rules_by_device[device.id],
            active_alerts=active_by_device[device.id],
        ):
            if alert.state == AlertState.OPEN:
                opened += 1
            else:
                resolved += 1
    db.flush()
    return {"evaluated_devices": len(devices), "opened": opened, "resolved": resolved}


def acknowledge_alert(db: Session, alert: Alert, user_id: uuid.UUID, now: datetime) -> Alert:
    """Transition OPEN to ACKNOWLEDGED, recording who and when."""
    if alert.state != AlertState.OPEN:
        raise invalid_transition("Only open alerts may be acknowledged.")
    alert.state = AlertState.ACKNOWLEDGED
    alert.acknowledged_at = now
    alert.acknowledged_by = user_id
    db.flush()
    return alert


def resolve_alert(
    db: Session,
    alert: Alert,
    user_id: uuid.UUID | None,
    now: datetime,
) -> Alert:
    """Human resolve of an active alert (``user_id`` None = automatic).

    Manual resolve stamps the operator; automatic recovery stamps NULL, so
    the driver of every resolution stays distinguishable in the row.
    """
    if alert.state not in AlertState.ACTIVE:
        raise invalid_transition("Only active alerts may be resolved.")
    alert.state = AlertState.RESOLVED
    alert.resolved_at = now
    alert.resolved_by = user_id
    db.flush()
    return alert
