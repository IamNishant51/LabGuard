"""Pure alert-evaluation semantics (M7.3): no HTTP, no fixtures beyond a session."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from labguard_api.errors import ApiError
from labguard_api.models import Alert, AlertState, Metric, Role
from labguard_api.services.alert_evaluator import (
    acknowledge_alert,
    breaches,
    consecutive_breach,
    metric_value,
    presence_breached,
    resolve_alert,
)
from tests.conftest import make_user


def test_breaches_gt_boundary() -> None:
    assert breaches("gt", 91.0, 90.0) is True
    assert breaches("gt", 90.0, 90.0) is False
    assert breaches("gt", 89.9, 90.0) is False


def test_breaches_missing_and_nonfinite_never_breach() -> None:
    assert breaches("gt", None, 90.0) is False
    assert breaches("gt", float("nan"), 90.0) is False
    assert breaches("gt", float("inf"), 90.0) is False
    assert breaches("gt", 95.0, float("nan")) is False


def test_breaches_unknown_operator_raises() -> None:
    with pytest.raises(ValueError):
        breaches("gte", 95.0, 90.0)


def test_consecutive_three_breaches_opens() -> None:
    breached, triggered = consecutive_breach([95.0, 93.0, 91.0], "gt", 90.0, 3)
    assert breached is True
    assert triggered == 95.0  # newest breaching sample


def test_consecutive_fewer_than_required() -> None:
    breached, triggered = consecutive_breach([95.0, 93.0], "gt", 90.0, 3)
    assert (breached, triggered) == (False, None)


def test_consecutive_null_breaks_sequence() -> None:
    # Chronological 95, null, 93 with N=2: the null resets the run.
    breached, _ = consecutive_breach([93.0, None, 95.0], "gt", 90.0, 2)
    assert breached is False


def test_consecutive_non_violation_breaks_sequence() -> None:
    # Chronological 95, 93, 85, 91 with N=3: 85 resets, final 91 is alone.
    breached, _ = consecutive_breach([91.0, 85.0, 93.0, 95.0], "gt", 90.0, 3)
    assert breached is False


def test_consecutive_nonfinite_breaks_sequence() -> None:
    breached, _ = consecutive_breach([93.0, float("nan"), 95.0], "gt", 90.0, 2)
    assert breached is False


def test_consecutive_trigger_is_newest() -> None:
    breached, triggered = consecutive_breach([99.0, 95.0, 93.0], "gt", 90.0, 2)
    assert (breached, triggered) == (True, 99.0)


def test_metric_value_extraction() -> None:
    row = Metric(cpu_percent=11.0, memory_percent=22.0, disk_percent=None)
    assert metric_value(row, "cpu") == 11.0
    assert metric_value(row, "memory") == 22.0
    assert metric_value(row, "disk") is None


def test_presence_never_seen_breaches_without_value() -> None:
    breached, value = presence_breached(None, 600.0, datetime.now(timezone.utc))
    assert (breached, value) == (True, None)


def test_presence_age_boundaries() -> None:
    now = datetime.now(timezone.utc)
    fresh = now - timedelta(seconds=30)
    breached, _ = presence_breached(fresh, 600.0, now)
    assert breached is False
    exact = now - timedelta(seconds=600)
    assert presence_breached(exact, 600.0, now)[0] is False  # strict >
    quiet = now - timedelta(seconds=700)
    breached, age = presence_breached(quiet, 600.0, now)
    assert breached is True
    assert age is not None and age == pytest.approx(700.0, abs=5.0)


def test_presence_naive_timestamps_treated_as_utc() -> None:
    # SQLite drops tz offsets; a naive last_seen must compare correctly.
    now = datetime.now(timezone.utc)
    naive_quiet = (now - timedelta(seconds=700)).replace(tzinfo=None)
    assert presence_breached(naive_quiet, 600.0, now)[0] is True


def _alert_row() -> Alert:
    import uuid

    return Alert(
        rule_id=uuid.uuid4(),
        lab_id=uuid.uuid4(),
        device_id=uuid.uuid4(),
        triggered_value=95.0,
        threshold=90.0,
        severity="critical",
        state=AlertState.OPEN,
    )


def test_acknowledge_transitions(db: Session) -> None:
    user = make_user(db, email="op@college.example", role=Role.STAFF)
    alert = _alert_row()
    db.add(alert)
    db.flush()
    acknowledge_alert(db, alert, user.id, datetime.now(timezone.utc))
    assert alert.state == AlertState.ACKNOWLEDGED
    assert alert.acknowledged_by == user.id and alert.acknowledged_at is not None
    with pytest.raises(ApiError) as exc:
        acknowledge_alert(db, alert, user.id, datetime.now(timezone.utc))
    assert exc.value.code == "INVALID_STATE_TRANSITION"


def test_acknowledge_resolved_is_invalid(db: Session) -> None:
    user = make_user(db, email="op@college.example", role=Role.STAFF)
    alert = _alert_row()
    alert.state = AlertState.RESOLVED
    db.add(alert)
    db.flush()
    with pytest.raises(ApiError) as exc:
        acknowledge_alert(db, alert, user.id, datetime.now(timezone.utc))
    assert exc.value.code == "INVALID_STATE_TRANSITION"


def test_resolve_records_driver(db: Session) -> None:
    user = make_user(db, email="op@college.example", role=Role.STAFF)
    manual = _alert_row()
    manual.state = AlertState.ACKNOWLEDGED
    automatic = _alert_row()
    db.add_all([manual, automatic])
    db.flush()
    resolve_alert(db, manual, user.id, datetime.now(timezone.utc))
    assert manual.state == AlertState.RESOLVED and manual.resolved_by == user.id
    resolve_alert(db, automatic, None, datetime.now(timezone.utc))
    assert automatic.state == AlertState.RESOLVED and automatic.resolved_by is None
    with pytest.raises(ApiError) as exc:
        resolve_alert(db, manual, user.id, datetime.now(timezone.utc))
    assert exc.value.code == "INVALID_STATE_TRANSITION"
