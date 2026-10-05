"""M7 alerts and incidents: alert_rules, alerts, incidents, incident_alerts.

Revision ID: 0004_m7_alerts_incidents
Revises: 0003_m4_enrollment_heartbeat (never edited).
Reviewed by hand against models.AlertRule/Alert/Incident/IncidentAlert:
table/column names, PKs, FKs with CASCADE/SET NULL, enum names, and
index names match the ORM metadata so that `alembic check` reports no
unexpected operations.
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_m7_alerts_incidents"
down_revision = "0003_m4_enrollment_heartbeat"
branch_labels = None
depends_on = None

_ACTIVE_ALERT_WHERE = "state IN ('open', 'acknowledged')"


def upgrade() -> None:
    op.create_table(
        "alert_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("device_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column(
            "metric",
            sa.Enum("cpu", "memory", "disk", "presence", name="alert_metric"),
            nullable=False,
        ),
        sa.Column(
            "operator",
            sa.Enum("gt", name="alert_operator"),
            nullable=False,
        ),
        sa.Column("threshold", sa.Float(), nullable=False),
        sa.Column("consecutive_samples", sa.Integer(), nullable=False),
        sa.Column(
            "severity",
            sa.Enum("info", "warning", "critical", name="severity"),
            nullable=False,
        ),
        sa.Column("is_enabled", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["device_id"], ["devices.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_alert_rules_lab_enabled", "alert_rules", ["lab_id", "is_enabled"], unique=False
    )
    op.create_table(
        "alerts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("rule_id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("device_id", sa.Uuid(), nullable=False),
        sa.Column("triggered_value", sa.Float(), nullable=True),
        sa.Column("threshold", sa.Float(), nullable=False),
        sa.Column(
            "severity",
            sa.Enum("info", "warning", "critical", name="severity"),
            nullable=False,
        ),
        sa.Column(
            "state",
            sa.Enum("open", "acknowledged", "resolved", name="alert_state"),
            nullable=False,
        ),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_by", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_by", sa.Uuid(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["rule_id"], ["alert_rules.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["device_id"], ["devices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["acknowledged_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["resolved_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_alerts_lab_id", "alerts", ["lab_id"], unique=False)
    op.create_index("ix_alerts_lab_state", "alerts", ["lab_id", "state"], unique=False)
    op.create_index(
        "ix_alerts_device_state", "alerts", ["device_id", "state"], unique=False
    )
    op.create_index("ix_alerts_rule_state", "alerts", ["rule_id", "state"], unique=False)
    op.create_index(
        "uq_alerts_rule_device_active",
        "alerts",
        ["rule_id", "device_id"],
        unique=True,
        postgresql_where=sa.text(_ACTIVE_ALERT_WHERE),
        sqlite_where=sa.text(_ACTIVE_ALERT_WHERE),
    )
    op.create_table(
        "incidents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.String(length=2000), nullable=True),
        sa.Column(
            "severity",
            sa.Enum("info", "warning", "critical", name="severity"),
            nullable=False,
        ),
        sa.Column(
            "state",
            sa.Enum("open", "acknowledged", "resolved", name="alert_state"),
            nullable=False,
        ),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_by", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_by", sa.Uuid(), nullable=True),
        sa.Column("resolution_notes", sa.String(length=2000), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["acknowledged_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["resolved_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_incidents_lab_state", "incidents", ["lab_id", "state"], unique=False
    )
    op.create_table(
        "incident_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("incident_id", sa.Uuid(), nullable=False),
        sa.Column("alert_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["incident_id"], ["incidents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["alert_id"], ["alerts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("incident_id", "alert_id", name="uq_incident_alerts_pair"),
    )
    op.create_index(
        "ix_incident_alerts_alert", "incident_alerts", ["alert_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_incident_alerts_alert", table_name="incident_alerts")
    op.drop_table("incident_alerts")
    op.drop_index("ix_incidents_lab_state", table_name="incidents")
    op.drop_table("incidents")
    op.drop_index(
        "uq_alerts_rule_device_active",
        table_name="alerts",
        postgresql_where=sa.text(_ACTIVE_ALERT_WHERE),
        sqlite_where=sa.text(_ACTIVE_ALERT_WHERE),
    )
    op.drop_index("ix_alerts_rule_state", table_name="alerts")
    op.drop_index("ix_alerts_device_state", table_name="alerts")
    op.drop_index("ix_alerts_lab_state", table_name="alerts")
    op.drop_index("ix_alerts_lab_id", table_name="alerts")
    op.drop_table("alerts")
    op.drop_index("ix_alert_rules_lab_enabled", table_name="alert_rules")
    op.drop_table("alert_rules")
    # PostgreSQL keeps enum types after their tables are dropped; remove the
    # M7-only types so downgrade-then-upgrade cycles work. SQLite (tests)
    # stores enums as VARCHAR, so these are no-ops there.
    bind = op.get_bind()
    for name, values in (
        ("alert_metric", ("cpu", "memory", "disk", "presence")),
        ("alert_operator", ("gt",)),
        ("severity", ("info", "warning", "critical")),
        ("alert_state", ("open", "acknowledged", "resolved")),
    ):
        sa.Enum(*values, name=name).drop(bind, checkfirst=True)
