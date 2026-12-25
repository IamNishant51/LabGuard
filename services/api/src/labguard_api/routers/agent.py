"""Agent heartbeat endpoint (M4): authenticated telemetry ingestion.

Authentication is per-device bearer token only — no human session, no
cookies. Device identity comes from the credential association; body
identity fields are ignored. Each accepted heartbeat writes one metric
row (plus volume rows), stamps ``last_seen_at``/``last_used_at`` from
the server clock, and refreshes the reported platform/agent version, all
in a single transaction. Heartbeats write no audit rows. M7.3 evaluates
enabled alert rules for the device in the same transaction (bounded
reads, automatic open/resolve only, still no audit rows).
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from labguard_api.database import get_db
from labguard_api.deps import CurrentDevice
from labguard_api.errors import ApiError
from labguard_api.models import Metric, MetricVolume
from labguard_api.schemas import HeartbeatIn, HeartbeatOut
from labguard_api.services.alert_evaluator import (
    _active_alert_map,
    _device_rules,
    evaluate_device_presence,
    evaluate_device_telemetry,
)
from labguard_api.throttle import heartbeat_allowed

router = APIRouter(prefix="/api/v1/agent", tags=["agent"])


@router.post("/heartbeat", response_model=HeartbeatOut)
def heartbeat(
    payload: HeartbeatIn,
    device_auth: CurrentDevice,
    db: Session = Depends(get_db),
) -> HeartbeatOut:
    device, credential = device_auth
    if not heartbeat_allowed(device.id):
        raise ApiError("RATE_LIMITED", "Too many heartbeats. Slow down and try again shortly.", 429)
    now = datetime.now(timezone.utc)
    metrics = payload.metrics
    row = Metric(
        device_id=device.id,
        recorded_at=now,
        agent_timestamp=payload.agent_timestamp,
        cpu_percent=metrics.cpu_percent,
        memory_percent=metrics.memory_percent,
        memory_used_bytes=metrics.memory_used_bytes,
        memory_total_bytes=metrics.memory_total_bytes,
        disk_percent=metrics.disk_percent,
        disk_used_bytes=metrics.disk_used_bytes,
        disk_total_bytes=metrics.disk_total_bytes,
    )
    db.add(row)
    db.flush()
    for volume in metrics.volumes:
        db.add(
            MetricVolume(
                metric_id=row.id,
                label=volume.label,
                disk_percent=volume.disk_percent,
                used_bytes=volume.used_bytes,
                total_bytes=volume.total_bytes,
            )
        )
    # Dual-boot note: each heartbeat reports the currently running OS, so
    # the stored platform/agent version tracks the latest reporter.
    if payload.platform is not None:
        device.platform = payload.platform
    if payload.agent_version is not None:
        device.agent_version = payload.agent_version
    device.last_seen_at = now
    credential.last_used_at = now
    db.flush()
    # M7.3: evaluate alert rules against the just-persisted telemetry, in
    # the same transaction so alert state commits exactly with the metric
    # row it was computed from. Reads are bounded (indexed rule lookup plus
    # at most MAX_CONSECUTIVE_SAMPLES metric rows per rule) and no audit
    # rows are written — heartbeats must not flood the log.
    rules = _device_rules(
        db,
        device,
        ("cpu", "memory", "disk", "presence"),
    )
    active_alerts = _active_alert_map(db, device.id, [rule.id for rule in rules])
    evaluate_device_telemetry(
        db,
        device,
        now,
        rules=[rule for rule in rules if rule.metric != "presence"],
        active_alerts=active_alerts,
    )
    evaluate_device_presence(
        db,
        device,
        now,
        rules=[rule for rule in rules if rule.metric == "presence"],
        active_alerts=active_alerts,
    )
    db.flush()
    return HeartbeatOut(accepted=True, server_time=now)
