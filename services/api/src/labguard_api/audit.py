"""Audit-event writer (M3 device lifecycle; M4 credential lifecycle; M7 alerts).

Writers run inside the request transaction via the shared session, so an
audit row commits exactly when the change it describes commits. Metadata
keys are allow-listed and values must be JSON scalars (or lists of them);
anything else is a programmer error and raises instead of being stored.
Heartbeats never write audit rows: at lab scale they would flood the log.
"""

from collections.abc import Mapping
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from labguard_api.models import AuditLog, User

DEVICE_REGISTERED = "device.registered"
DEVICE_UPDATED = "device.updated"
DEVICE_DEACTIVATED = "device.deactivated"
DEVICE_REACTIVATED = "device.reactivated"
DEVICE_ENROLLMENT_ISSUED = "device.enrollment_issued"
DEVICE_CREDENTIAL_REVOKED = "device.credential_revoked"

DEVICE_ACTIONS = frozenset(
    {
        DEVICE_REGISTERED,
        DEVICE_UPDATED,
        DEVICE_DEACTIVATED,
        DEVICE_REACTIVATED,
        DEVICE_ENROLLMENT_ISSUED,
        DEVICE_CREDENTIAL_REVOKED,
    }
)

ALERT_RULE_CREATED = "alert_rule.created"
ALERT_RULE_UPDATED = "alert_rule.updated"
ALERT_RULE_ENABLED = "alert_rule.enabled"
ALERT_RULE_DISABLED = "alert_rule.disabled"
ALERT_ACKNOWLEDGED = "alert.acknowledged"
ALERT_RESOLVED = "alert.resolved"
LAB_CREATED = "lab.created"
LAB_UPDATED = "lab.updated"
LAB_MEMBER_ADDED = "lab_member.added"
LAB_MEMBER_UPDATED = "lab_member.updated"
LAB_MEMBER_REMOVED = "lab_member.removed"
USER_CREATED = "user.created"
USER_UPDATED = "user.updated"
INCIDENT_CREATED = "incident.created"
INCIDENT_UPDATED = "incident.updated"
INCIDENT_ACKNOWLEDGED = "incident.acknowledged"
INCIDENT_RESOLVED = "incident.resolved"
INCIDENT_ALERT_ATTACHED = "incident.alert_attached"

ALERT_ACTIONS = frozenset(
    {
        ALERT_RULE_CREATED,
        ALERT_RULE_UPDATED,
        ALERT_RULE_ENABLED,
        ALERT_RULE_DISABLED,
        ALERT_ACKNOWLEDGED,
        ALERT_RESOLVED,
        INCIDENT_CREATED,
        INCIDENT_UPDATED,
        INCIDENT_ACKNOWLEDGED,
        INCIDENT_RESOLVED,
        INCIDENT_ALERT_ATTACHED,
    }
)

ALL_ACTIONS = (
    DEVICE_ACTIONS
    | ALERT_ACTIONS
    | frozenset(
        {
            LAB_CREATED,
            LAB_UPDATED,
            LAB_MEMBER_ADDED,
            LAB_MEMBER_UPDATED,
            LAB_MEMBER_REMOVED,
            USER_CREATED,
            USER_UPDATED,
        }
    )
)

# Never secrets, tokens, hashes, or free-form user input beyond the values below.
# ``credential_id`` is a non-secret UUID identifying which credential row an
# enrollment/revocation event refers to. M7 ids (``rule_id``, ``alert_id``,
# ``incident_id``) are likewise non-secret UUIDs; ``name``/``title`` are
# short staff-supplied labels, never telemetry or credentials.
METADATA_KEYS = frozenset(
    {
        "hostname",
        "lab_id",
        "display_name",
        "platform",
        "agent_version",
        "is_active",
        "changed",
        "credential_id",
        "rule_id",
        "alert_id",
        "incident_id",
        "name",
        "title",
        "metric",
        "threshold",
        "severity",
        "state",
        "email",
        "role",
        "user_id",
    }
)

_SCALARS = (str, int, float, bool, type(None))


def _check_metadata(metadata: Mapping[str, Any] | None) -> dict[str, Any] | None:
    if metadata is None:
        return None
    clean: dict[str, Any] = {}
    for key, value in metadata.items():
        if key not in METADATA_KEYS:
            raise ValueError(f"Audit metadata key is not allow-listed: {key!r}.")
        if isinstance(value, _SCALARS):
            clean[key] = value
        elif isinstance(value, list) and all(isinstance(item, _SCALARS) for item in value):
            clean[key] = list(value)
        else:
            raise ValueError(f"Audit metadata value for {key!r} is not a JSON scalar.")
    return clean


def record_audit(
    db: Session,
    *,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: UUID | str | None,
    metadata: Mapping[str, Any] | None = None,
) -> AuditLog:
    """Append one audit row to the current transaction (flush, no commit)."""
    if action not in ALL_ACTIONS:
        raise ValueError(f"Unknown audit action: {action!r}.")
    row = AuditLog(
        actor_user_id=actor.id if actor is not None else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        meta=_check_metadata(metadata),
    )
    db.add(row)
    db.flush()
    return row
