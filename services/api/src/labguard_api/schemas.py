"""Pydantic request/response schemas for M2 auth/labs, M3 devices, M4 enrollment,
M7 alert rules, alerts, and incidents."""

import re
import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, ValidationInfo, field_validator

from labguard_api.models import AlertMetric, AlertOperator, Role, Severity
from labguard_api.security import BCRYPT_MAX_BYTES

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_HOSTNAME_RE = re.compile(r"^[a-z0-9]([a-z0-9._-]{0,253}[a-z0-9])?$")
MIN_PASSWORD_LEN = 12
MAX_HOSTNAME_LEN = 255
MAX_TEXT_LEN_32 = 32
MAX_VOLUME_LABEL_LEN = 64
MAX_VOLUMES_PER_HEARTBEAT = 32


def normalize_hostname(value: str) -> str:
    """Strip and lowercase; device identity is case-insensitive (M3).

    M4 enrollment must apply the same normalization before binding a
    credential, or `LAB-PC-01` at registration will not match the agent's
    report. Only alphanumerics plus `.`, `_`, `-` are accepted.
    """
    name = value.strip().lower()
    if not name:
        raise ValueError("Hostname must not be blank.")
    if len(name) > MAX_HOSTNAME_LEN:
        raise ValueError(f"Hostname must be at most {MAX_HOSTNAME_LEN} characters.")
    if not _HOSTNAME_RE.match(name):
        raise ValueError(
            "Hostname may only contain letters, digits, dots, underscores, and hyphens."
        )
    return name


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if not _EMAIL_RE.match(email):
        raise ValueError("Enter a valid email address.")
    return email


def check_password_length(value: str | None) -> str | None:
    if value is None:
        return None
    if len(value.encode("utf-8")) > BCRYPT_MAX_BYTES:
        raise ValueError(f"Password must be at most {BCRYPT_MAX_BYTES} bytes.")
    return value


def strip_non_empty(value: str, label: str, max_length: int) -> str:
    value = value.strip()
    if not value:
        raise ValueError(f"{label} must not be blank.")
    if len(value) > max_length:
        raise ValueError(f"{label} must be at most {max_length} characters.")
    return value


class LoginIn(BaseModel):
    email: str
    password: str

    _norm = field_validator("email")(normalize_email)


class BootstrapIn(BaseModel):
    email: str
    password: str = Field(min_length=MIN_PASSWORD_LEN)
    display_name: str = Field(min_length=1, max_length=100)

    _norm = field_validator("email")(normalize_email)
    _pw = field_validator("password")(check_password_length)

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str) -> str:
        return strip_non_empty(value, "Display name", 100)


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class UserIn(BaseModel):
    """Create a staff account (M9). Global-admin only; bootstrap creates the first."""

    email: str
    password: str = Field(min_length=MIN_PASSWORD_LEN)
    display_name: str = Field(min_length=1, max_length=100)
    role: str = Field(default=Role.STAFF)

    _norm = field_validator("email")(normalize_email)
    _pw = field_validator("password")(check_password_length)

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str) -> str:
        return strip_non_empty(value, "Display name", 100)

    @field_validator("role")
    @classmethod
    def _role(cls, value: str) -> str:
        if value not in Role.ALL:
            raise ValueError(f"Role must be one of {', '.join(Role.ALL)}.")
        return value


class UserPatch(BaseModel):
    """Update a staff account (M9). Only provided fields change.

    A new ``password`` revokes that account's active sessions, so a reset
    also signs out any stolen session.
    """

    display_name: str | None = Field(default=None, max_length=100)
    password: str | None = Field(default=None, min_length=MIN_PASSWORD_LEN)
    role: str | None = None
    is_active: bool | None = None

    _pw = field_validator("password")(check_password_length)

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return strip_non_empty(value, "Display name", 100)

    @field_validator("role")
    @classmethod
    def _role(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in Role.ALL:
            raise ValueError(f"Role must be one of {', '.join(Role.ALL)}.")
        return value


class AuditLogOut(BaseModel):
    """One audit row with the acting account's display fields (M9 read model).

    Metadata is allow-listed at write time and never holds secrets.
    """

    id: int
    actor_user_id: uuid.UUID | None
    actor_email: str | None
    actor_display_name: str | None
    action: str
    entity_type: str
    entity_id: str | None
    metadata: dict[str, Any] | None
    created_at: datetime


class LabIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    location: str | None = Field(default=None, max_length=200)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        return strip_non_empty(value, "Lab name", 100)


class LabOut(BaseModel):
    id: uuid.UUID
    name: str
    location: str | None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class LabPatch(BaseModel):
    """Update a lab (M9). Only provided fields change; null clears location."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    location: str | None = Field(default=None, max_length=200)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return strip_non_empty(value, "Lab name", 100)


class MemberIn(BaseModel):
    user_id: uuid.UUID
    role: str = Field(default=Role.VIEWER)

    @field_validator("role")
    @classmethod
    def _role(cls, value: str) -> str:
        if value not in Role.ALL:
            raise ValueError(f"Role must be one of {', '.join(Role.ALL)}.")
        return value


class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    display_name: str
    role: str


class DeviceIn(BaseModel):
    lab_id: uuid.UUID
    hostname: str = Field(min_length=1, max_length=MAX_HOSTNAME_LEN)
    display_name: str | None = Field(default=None, max_length=255)
    platform: str | None = Field(default=None, max_length=32)
    agent_version: str | None = Field(default=None, max_length=32)

    _hostname = field_validator("hostname")(normalize_hostname)

    @field_validator("display_name", "platform", "agent_version")
    @classmethod
    def _optional_text(cls, value: str | None, info: ValidationInfo) -> str | None:
        if value is None:
            return None
        label = str(info.field_name).replace("_", " ").capitalize()
        limit = 255 if info.field_name == "display_name" else 32
        return strip_non_empty(value, label, limit)


class DevicePatch(BaseModel):
    display_name: str | None = Field(default=None, max_length=255)
    platform: str | None = Field(default=None, max_length=32)
    agent_version: str | None = Field(default=None, max_length=32)
    is_active: bool | None = None

    @field_validator("display_name", "platform", "agent_version")
    @classmethod
    def _optional_patch_text(cls, value: str | None, info: ValidationInfo) -> str | None:
        if value is None:
            return None
        label = str(info.field_name).replace("_", " ").capitalize()
        limit = 255 if info.field_name == "display_name" else 32
        return strip_non_empty(value, label, limit)


class DeviceOut(BaseModel):
    id: uuid.UUID
    lab_id: uuid.UUID
    hostname: str
    display_name: str | None
    platform: str | None
    agent_version: str | None
    is_active: bool
    last_seen_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class Page(BaseModel):
    items: list[Any]
    page: int
    page_size: int
    total: int


def paginate(query_total: int, page: int, page_size: int, items: list[Any]) -> Page:
    return Page(items=items, page=page, page_size=page_size, total=query_total)


class EnrollmentTokenOut(BaseModel):
    """Issuance response: the only place the raw token ever appears (M4)."""

    device_id: uuid.UUID
    credential_id: uuid.UUID
    token: str
    issued_at: datetime
    expires_at: datetime | None = None


class RevokeAgentOut(BaseModel):
    device_id: uuid.UUID
    revoked: int


def _short_text(value: str | None, label: str, limit: int = MAX_TEXT_LEN_32) -> str | None:
    if value is None:
        return None
    return strip_non_empty(value, label, limit)


class HeartbeatVolumeIn(BaseModel):
    label: str = Field(min_length=1, max_length=MAX_VOLUME_LABEL_LEN)
    disk_percent: float = Field(ge=0, le=100, allow_inf_nan=False)
    used_bytes: int = Field(ge=0)
    total_bytes: int = Field(ge=0)

    @field_validator("label")
    @classmethod
    def _label(cls, value: str) -> str:
        return strip_non_empty(value, "Volume label", MAX_VOLUME_LABEL_LEN)


class HeartbeatMetricsIn(BaseModel):
    cpu_percent: float = Field(ge=0, le=100, allow_inf_nan=False)
    memory_percent: float = Field(ge=0, le=100, allow_inf_nan=False)
    memory_used_bytes: int | None = Field(default=None, ge=0)
    memory_total_bytes: int | None = Field(default=None, ge=0)
    disk_percent: float | None = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    disk_used_bytes: int | None = Field(default=None, ge=0)
    disk_total_bytes: int | None = Field(default=None, ge=0)
    volumes: list[HeartbeatVolumeIn] = Field(
        default_factory=list, max_length=MAX_VOLUMES_PER_HEARTBEAT
    )


class HeartbeatIn(BaseModel):
    """Agent heartbeat body (M4).

    Device identity always comes from the bearer credential, never from
    this body: ``hostname`` is accepted but ignored so older agents that
    send it keep working.
    """

    hostname: str | None = Field(default=None, max_length=MAX_HOSTNAME_LEN)
    platform: str | None = Field(default=None, max_length=MAX_TEXT_LEN_32)
    agent_version: str | None = Field(default=None, max_length=MAX_TEXT_LEN_32)
    agent_timestamp: datetime | None = None
    metrics: HeartbeatMetricsIn

    @field_validator("platform", "agent_version")
    @classmethod
    def _reported_text(cls, value: str | None, info: ValidationInfo) -> str | None:
        if value is None:
            return None
        label = str(info.field_name).replace("_", " ").capitalize()
        return strip_non_empty(value, label, MAX_TEXT_LEN_32)


class HeartbeatOut(BaseModel):
    accepted: bool
    server_time: datetime


class MetricVolumeOut(BaseModel):
    """Per-volume disk detail for one stored heartbeat (M6 read model)."""

    label: str
    disk_percent: float
    used_bytes: int
    total_bytes: int

    model_config = {"from_attributes": True}


class MetricOut(BaseModel):
    """One stored heartbeat row with server-recorded timeline (M6 read model).

    Only dashboard fields are serialized: no agent credentials, token
    hashes, session tokens, or audit metadata ever appear here.
    """

    id: int
    recorded_at: datetime
    agent_timestamp: datetime | None
    cpu_percent: float
    memory_percent: float
    memory_used_bytes: int | None
    memory_total_bytes: int | None
    disk_percent: float | None
    disk_used_bytes: int | None
    disk_total_bytes: int | None
    volumes: list[MetricVolumeOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class MetricsHistoryOut(BaseModel):
    """Keyset-paginated metric history, newest first."""

    items: list[MetricOut]
    next_cursor: str | None = None


MAX_RULE_NAME_LEN = 100
MAX_CONSECUTIVE_SAMPLES = 10
MAX_PRESENCE_THRESHOLD_SECONDS = 2592000  # 30 days


class AlertRuleIn(BaseModel):
    """Create an alert rule (M7). ``device_id`` NULL watches the whole lab."""

    lab_id: uuid.UUID
    device_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=MAX_RULE_NAME_LEN)
    metric: str
    operator: str = Field(default=AlertOperator.GT)
    threshold: float = Field(allow_inf_nan=False)
    consecutive_samples: int = Field(default=1, ge=1, le=MAX_CONSECUTIVE_SAMPLES)
    severity: str = Field(default=Severity.WARNING)
    is_enabled: bool = True

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        return strip_non_empty(value, "Rule name", MAX_RULE_NAME_LEN)

    @field_validator("metric")
    @classmethod
    def _metric(cls, value: str) -> str:
        if value not in AlertMetric.ALL:
            raise ValueError(f"Metric must be one of {', '.join(AlertMetric.ALL)}.")
        return value

    @field_validator("operator")
    @classmethod
    def _operator(cls, value: str) -> str:
        if value not in AlertOperator.ALL:
            raise ValueError(f"Operator must be one of {', '.join(AlertOperator.ALL)}.")
        return value

    @field_validator("severity")
    @classmethod
    def _severity(cls, value: str) -> str:
        if value not in Severity.ALL:
            raise ValueError(f"Severity must be one of {', '.join(Severity.ALL)}.")
        return value

    @field_validator("threshold")
    @classmethod
    def _threshold_range(cls, value: float, info: ValidationInfo) -> float:
        metric = (info.data or {}).get("metric")
        if metric == AlertMetric.PRESENCE:
            if not 1 <= value <= MAX_PRESENCE_THRESHOLD_SECONDS:
                raise ValueError(
                    "Presence threshold must be between 1 and "
                    f"{MAX_PRESENCE_THRESHOLD_SECONDS} seconds."
                )
        elif metric in (AlertMetric.CPU, AlertMetric.MEMORY, AlertMetric.DISK):
            if not 0 <= value <= 100:
                raise ValueError("Percentage threshold must be between 0 and 100.")
        return value

    @field_validator("consecutive_samples")
    @classmethod
    def _consecutive(cls, value: int, info: ValidationInfo) -> int:
        if (info.data or {}).get("metric") == AlertMetric.PRESENCE and value != 1:
            raise ValueError("Presence rules evaluate a single heartbeat age.")
        return value


class AlertRulePatch(BaseModel):
    """Update a rule (M7). Only provided fields change; scope is set-only."""

    name: str | None = Field(default=None, min_length=1, max_length=MAX_RULE_NAME_LEN)
    device_id: uuid.UUID | None = None
    threshold: float | None = Field(default=None, allow_inf_nan=False)
    consecutive_samples: int | None = Field(default=None, ge=1, le=MAX_CONSECUTIVE_SAMPLES)
    severity: str | None = None
    is_enabled: bool | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return strip_non_empty(value, "Rule name", MAX_RULE_NAME_LEN)

    @field_validator("severity")
    @classmethod
    def _severity(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in Severity.ALL:
            raise ValueError(f"Severity must be one of {', '.join(Severity.ALL)}.")
        return value


class AlertRuleOut(BaseModel):
    id: uuid.UUID
    lab_id: uuid.UUID
    device_id: uuid.UUID | None
    name: str
    metric: str
    operator: str
    threshold: float
    consecutive_samples: int
    severity: str
    is_enabled: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AlertOut(BaseModel):
    """One alert instance (M7 read model). ``resolved_by`` NULL with
    ``resolved_at`` set means evaluation auto-resolved on recovery."""

    id: uuid.UUID
    rule_id: uuid.UUID
    lab_id: uuid.UUID
    device_id: uuid.UUID
    triggered_value: float | None
    threshold: float
    severity: str
    state: str
    opened_at: datetime
    acknowledged_at: datetime | None
    acknowledged_by: uuid.UUID | None
    resolved_at: datetime | None
    resolved_by: uuid.UUID | None
    updated_at: datetime

    model_config = {"from_attributes": True}


class PresenceSweepOut(BaseModel):
    """Presence-sweep result (M7.3): counts only, never alert bodies."""

    evaluated_devices: int
    opened: int
    resolved: int


MAX_INCIDENT_TITLE_LEN = 200
MAX_INCIDENT_TEXT_LEN = 2000
MAX_INCIDENT_ALERT_IDS = 100


class IncidentIn(BaseModel):
    """Create an incident (M7.4) from one or more same-lab alerts."""

    lab_id: uuid.UUID
    title: str = Field(min_length=1, max_length=MAX_INCIDENT_TITLE_LEN)
    description: str | None = Field(default=None, max_length=MAX_INCIDENT_TEXT_LEN)
    severity: str = Field(default=Severity.WARNING)
    alert_ids: list[uuid.UUID] = Field(min_length=1, max_length=MAX_INCIDENT_ALERT_IDS)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        return strip_non_empty(value, "Incident title", MAX_INCIDENT_TITLE_LEN)

    @field_validator("description")
    @classmethod
    def _description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        if not text:
            return None
        if len(text) > MAX_INCIDENT_TEXT_LEN:
            raise ValueError(f"Description must be at most {MAX_INCIDENT_TEXT_LEN} characters.")
        return text

    @field_validator("severity")
    @classmethod
    def _severity(cls, value: str) -> str:
        if value not in Severity.ALL:
            raise ValueError(f"Severity must be one of {', '.join(Severity.ALL)}.")
        return value


class IncidentPatch(BaseModel):
    """Update an incident (M7). Only provided fields change."""

    title: str | None = Field(default=None, min_length=1, max_length=MAX_INCIDENT_TITLE_LEN)
    description: str | None = Field(default=None, max_length=MAX_INCIDENT_TEXT_LEN)
    severity: str | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return strip_non_empty(value, "Incident title", MAX_INCIDENT_TITLE_LEN)

    @field_validator("description")
    @classmethod
    def _description(cls, value: str | None) -> str | None:
        # Mirrors IncidentIn: blank clears back to NULL instead of storing "".
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("severity")
    @classmethod
    def _severity(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in Severity.ALL:
            raise ValueError(f"Severity must be one of {', '.join(Severity.ALL)}.")
        return value


class ResolveIn(BaseModel):
    """Resolve an incident (M7) with optional staff notes."""

    resolution_notes: str | None = Field(default=None, max_length=MAX_INCIDENT_TEXT_LEN)

    @field_validator("resolution_notes")
    @classmethod
    def _notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None


class IncidentOut(BaseModel):
    id: uuid.UUID
    lab_id: uuid.UUID
    title: str
    description: str | None
    severity: str
    state: str
    alert_count: int = 0
    acknowledged_at: datetime | None
    acknowledged_by: uuid.UUID | None
    resolved_at: datetime | None
    resolved_by: uuid.UUID | None
    resolution_notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class IncidentAlertIn(BaseModel):
    """Attach one alert to an incident (M7). Same-lab only."""

    alert_id: uuid.UUID


class IncidentDetailOut(IncidentOut):
    """Incident with its attached alerts, oldest attachment first (M7.4)."""

    alerts: list[AlertOut] = Field(default_factory=list)
