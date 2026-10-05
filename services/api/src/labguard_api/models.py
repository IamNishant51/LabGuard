"""LabGuard M7 ORM models: users, labs, memberships, devices, sessions, audit,
agent credentials, heartbeat metrics, alert rules, alerts, and incidents.

Devices carry identity/lifecycle fields. M4 adds per-device bearer
credentials (hash at rest, shown once at issuance, revocation-based
lifecycle) and server-stamped heartbeat metrics. M7 adds alert rules
(evaluated against heartbeat telemetry), alert instances (deduplicated
per rule+device while open), and incidents grouping related alerts.
"""

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON, Uuid

from labguard_api.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Role:
    ADMIN = "admin"
    STAFF = "staff"
    VIEWER = "viewer"
    ALL = (ADMIN, STAFF, VIEWER)


RoleEnum = Enum(*Role.ALL, name="role", validate_strings=True)


class User(Base):
    """Staff account. Email stored normalized (lowercased); password never plaintext."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(RoleEnum, nullable=False, default=Role.ADMIN)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    memberships: Mapped[list["LabMembership"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    sessions: Mapped[list["UserSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class Lab(Base):
    """Monitored computer lab. Memberships scope which users may see it."""

    __tablename__ = "labs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    memberships: Mapped[list["LabMembership"]] = relationship(
        back_populates="lab", cascade="all, delete-orphan", passive_deletes=True
    )
    devices: Mapped[list["Device"]] = relationship(
        back_populates="lab", cascade="all, delete-orphan", passive_deletes=True
    )


class LabMembership(Base):
    """Lab-scoped role assignment. Composite PK prevents duplicate memberships."""

    __tablename__ = "lab_memberships"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    lab_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("labs.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[str] = mapped_column(RoleEnum, nullable=False, default=Role.VIEWER)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    user: Mapped[User] = relationship(back_populates="memberships")
    lab: Mapped[Lab] = relationship(back_populates="memberships")


class Device(Base):
    """Registered computer (M3 identity record; M4 credential + heartbeat target).

    Identity is (lab_id, hostname): hostnames are stored stripped and
    lowercased so identity is case-insensitive. Both fields are immutable
    after registration; only metadata and the active flag change.
    ``last_seen_at`` is written by the M4 heartbeat only.
    """

    __tablename__ = "devices"
    __table_args__ = (UniqueConstraint("lab_id", "hostname", name="uq_devices_lab_hostname"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    lab_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("labs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    hostname: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    platform: Mapped[str | None] = mapped_column(String(32), nullable=True)
    agent_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    lab: Mapped[Lab] = relationship(back_populates="devices")
    credentials: Mapped[list["AgentCredential"]] = relationship(
        back_populates="device", cascade="all, delete-orphan", passive_deletes=True
    )
    metrics: Mapped[list["Metric"]] = relationship(
        back_populates="device", cascade="all, delete-orphan", passive_deletes=True
    )


class UserSession(Base):
    """Server-side session. Only the SHA-256 hash of the opaque token is stored."""

    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(256), nullable=True)

    user: Mapped[User] = relationship(back_populates="sessions")


class AuditLog(Base):
    """Administrative audit event (M3 writers: device lifecycle only).

    Actor is nullable so system actions can be recorded; deleting a user
    keeps their rows (SET NULL). Metadata keys are allow-listed in
    ``audit.record_audit`` and must never contain secrets or raw tokens.
    There is no read endpoint in M3; rows are inspectable via the database
    until a viewer arrives with a later milestone.
    """

    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_logs_entity", "entity_type", "entity_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    meta: Mapped[dict[str, Any] | None] = mapped_column("metadata", JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    actor: Mapped[User | None] = relationship()


class AgentCredential(Base):
    """Per-device bearer credential (M4).

    Only the SHA-256 hex digest of the opaque token is stored; the raw
    token is shown exactly once in the issuance response. Lifecycle is
    revocation-based: ``revoked_at`` set means the credential is dead.
    ``expires_at`` is reserved for a future expiry policy and is NULL
    (never expires) until one is documented. Several active credentials
    may exist per device; revocation clears all of them at once.
    """

    __tablename__ = "agent_credentials"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    device: Mapped[Device] = relationship(back_populates="credentials")


class Metric(Base):
    """One accepted heartbeat, stamped with the server clock (M4).

    ``recorded_at`` is always server time; ``agent_timestamp`` is the
    optional client-reported clock. Percentages are 0-100; byte counts
    are non-negative (enforced by CHECK constraints as well as schemas).
    """

    __tablename__ = "metrics"
    __table_args__ = (
        Index("ix_metrics_device_recorded", "device_id", "recorded_at"),
        CheckConstraint("cpu_percent >= 0 AND cpu_percent <= 100", name="ck_metrics_cpu_range"),
        CheckConstraint(
            "memory_percent >= 0 AND memory_percent <= 100", name="ck_metrics_memory_range"
        ),
        CheckConstraint(
            "disk_percent IS NULL OR (disk_percent >= 0 AND disk_percent <= 100)",
            name="ck_metrics_disk_range",
        ),
        CheckConstraint(
            "memory_used_bytes IS NULL OR memory_used_bytes >= 0",
            name="ck_metrics_memory_used_nonneg",
        ),
        CheckConstraint(
            "memory_total_bytes IS NULL OR memory_total_bytes >= 0",
            name="ck_metrics_memory_total_nonneg",
        ),
        CheckConstraint(
            "disk_used_bytes IS NULL OR disk_used_bytes >= 0",
            name="ck_metrics_disk_used_nonneg",
        ),
        CheckConstraint(
            "disk_total_bytes IS NULL OR disk_total_bytes >= 0",
            name="ck_metrics_disk_total_nonneg",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    agent_timestamp: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cpu_percent: Mapped[float] = mapped_column(Float, nullable=False)
    memory_percent: Mapped[float] = mapped_column(Float, nullable=False)
    memory_used_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    memory_total_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    disk_percent: Mapped[float | None] = mapped_column(Float, nullable=True)
    disk_used_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    disk_total_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)

    device: Mapped[Device] = relationship(back_populates="metrics")
    volumes: Mapped[list["MetricVolume"]] = relationship(
        back_populates="metric", cascade="all, delete-orphan", passive_deletes=True
    )


class MetricVolume(Base):
    """Per-volume disk detail for one heartbeat (M4)."""

    __tablename__ = "metric_volumes"
    __table_args__ = (
        CheckConstraint(
            "disk_percent >= 0 AND disk_percent <= 100", name="ck_metric_volumes_disk_range"
        ),
        CheckConstraint("used_bytes >= 0", name="ck_metric_volumes_used_nonneg"),
        CheckConstraint("total_bytes >= 0", name="ck_metric_volumes_total_nonneg"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    metric_id: Mapped[int] = mapped_column(
        ForeignKey("metrics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(64), nullable=False)
    disk_percent: Mapped[float] = mapped_column(Float, nullable=False)
    used_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    total_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)

    metric: Mapped[Metric] = relationship(back_populates="volumes")


class AlertMetric:
    """Threshold metric a rule watches. ``PRESENCE`` means heartbeat absence
    (threshold = seconds without a heartbeat); the rest compare the latest
    heartbeat's percentage readings against ``threshold``."""

    CPU = "cpu"
    MEMORY = "memory"
    DISK = "disk"
    PRESENCE = "presence"
    ALL = (CPU, MEMORY, DISK, PRESENCE)


AlertMetricEnum = Enum(*AlertMetric.ALL, name="alert_metric", validate_strings=True)


class AlertOperator:
    GT = "gt"
    ALL = (GT,)


AlertOperatorEnum = Enum(*AlertOperator.ALL, name="alert_operator", validate_strings=True)


class Severity:
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"
    ALL = (INFO, WARNING, CRITICAL)


SeverityEnum = Enum(*Severity.ALL, name="severity", validate_strings=True)


class AlertState:
    OPEN = "open"
    ACKNOWLEDGED = "acknowledged"
    RESOLVED = "resolved"
    ALL = (OPEN, ACKNOWLEDGED, RESOLVED)
    ACTIVE = (OPEN, ACKNOWLEDGED)


AlertStateEnum = Enum(*AlertState.ALL, name="alert_state", validate_strings=True)


class AlertRule(Base):
    """Threshold rule (M7): lab-scoped, optionally device-scoped.

    A rule with ``device_id`` NULL watches every active device in the lab;
    otherwise only that device. ``PRESENCE`` rules compare heartbeat age
    against ``threshold`` seconds; other metrics compare percentage readings
    and require ``consecutive_samples`` consecutive breaches before firing.
    """

    __tablename__ = "alert_rules"
    __table_args__ = (Index("ix_alert_rules_lab_enabled", "lab_id", "is_enabled"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    lab_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("labs.id", ondelete="CASCADE"), nullable=False
    )
    device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    metric: Mapped[str] = mapped_column(AlertMetricEnum, nullable=False)
    operator: Mapped[str] = mapped_column(
        AlertOperatorEnum, nullable=False, default=AlertOperator.GT
    )
    threshold: Mapped[float] = mapped_column(Float, nullable=False)
    consecutive_samples: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    severity: Mapped[str] = mapped_column(
        SeverityEnum, nullable=False, default=Severity.WARNING
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    lab: Mapped[Lab] = relationship()
    device: Mapped[Device | None] = relationship()


class Alert(Base):
    """One detected condition (M7): opened by evaluation, closed by recovery.

    At most one non-resolved alert exists per (rule, device) — enforced by
    a partial unique index — so a sustained breach keeps a single OPEN
    alert instead of one per heartbeat. ``resolved_by`` NULL with
    ``resolved_at`` set means evaluation auto-resolved on recovery; a user
    id means a human resolved it.
    """

    __tablename__ = "alerts"
    __table_args__ = (
        Index("ix_alerts_lab_state", "lab_id", "state"),
        Index("ix_alerts_device_state", "device_id", "state"),
        Index("ix_alerts_rule_state", "rule_id", "state"),
        Index(
            "uq_alerts_rule_device_active",
            "rule_id",
            "device_id",
            unique=True,
            postgresql_where=text("state IN ('open', 'acknowledged')"),
            sqlite_where=text("state IN ('open', 'acknowledged')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    rule_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("alert_rules.id", ondelete="CASCADE"), nullable=False
    )
    lab_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("labs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    triggered_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    threshold: Mapped[float] = mapped_column(Float, nullable=False)
    severity: Mapped[str] = mapped_column(SeverityEnum, nullable=False)
    state: Mapped[str] = mapped_column(
        AlertStateEnum, nullable=False, default=AlertState.OPEN
    )
    opened_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    acknowledged_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    rule: Mapped[AlertRule] = relationship()
    lab: Mapped[Lab] = relationship()
    device: Mapped[Device] = relationship()


class Incident(Base):
    """Operational grouping of related alerts (M7), created by staff."""

    __tablename__ = "incidents"
    __table_args__ = (Index("ix_incidents_lab_state", "lab_id", "state"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    lab_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("labs.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    severity: Mapped[str] = mapped_column(
        SeverityEnum, nullable=False, default=Severity.WARNING
    )
    state: Mapped[str] = mapped_column(
        AlertStateEnum, nullable=False, default=AlertState.OPEN
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    acknowledged_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolution_notes: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    lab: Mapped[Lab] = relationship()
    alert_links: Mapped[list["IncidentAlert"]] = relationship(
        back_populates="incident", cascade="all, delete-orphan", passive_deletes=True
    )


class IncidentAlert(Base):
    """Link between an incident and one of its alerts (M7).

    Both sides must live in the incident's lab (enforced in the service
    layer). No delete endpoints exist for alerts or incidents, so CASCADE
    only cleans up link rows with their parent.
    """

    __tablename__ = "incident_alerts"
    __table_args__ = (
        UniqueConstraint("incident_id", "alert_id", name="uq_incident_alerts_pair"),
        Index("ix_incident_alerts_alert", "alert_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    incident_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False
    )
    alert_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    incident: Mapped[Incident] = relationship(back_populates="alert_links")
    alert: Mapped[Alert] = relationship()
