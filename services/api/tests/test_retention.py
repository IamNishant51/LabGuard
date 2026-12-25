"""Retention maintenance tests: dry-run counts and guarded deletion."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.models import Device, Lab, Metric, MetricVolume, UserSession
from retention import prune, retention_counts
from labguard_api.security import hash_session_token
from tests.conftest import make_user


def test_retention_counts_and_prune_remove_only_expired_rows(db: Session) -> None:
    now = datetime.now(timezone.utc)
    user = make_user(db, email="retention@college.example")
    lab = Lab(name="Retention Lab")
    db.add(lab)
    db.flush()
    device = Device(lab_id=lab.id, hostname="retention-pc-01")
    db.add(device)
    db.flush()
    old_metric = Metric(
        device_id=device.id,
        recorded_at=now - timedelta(days=31),
        cpu_percent=10,
        memory_percent=20,
    )
    fresh_metric = Metric(
        device_id=device.id,
        recorded_at=now - timedelta(days=1),
        cpu_percent=10,
        memory_percent=20,
    )
    db.add_all([old_metric, fresh_metric])
    db.flush()
    db.add(MetricVolume(metric_id=old_metric.id, label="C:", disk_percent=10, used_bytes=1, total_bytes=2))
    db.add_all(
        [
            UserSession(
                user_id=user.id,
                token_hash=hash_session_token("old-session"),
                expires_at=now - timedelta(days=1),
            ),
            UserSession(
                user_id=user.id,
                token_hash=hash_session_token("fresh-session"),
                expires_at=now + timedelta(days=1),
            ),
        ]
    )
    db.flush()

    metric_cutoff = now - timedelta(days=30)
    session_cutoff = now - timedelta(days=7)
    assert retention_counts(db, metric_cutoff, session_cutoff) == {"metrics": 1, "sessions": 1}

    deleted = prune(db, metric_cutoff, session_cutoff)
    db.flush()
    assert deleted == {"metric_volumes": 1, "metrics": 1, "sessions": 1}
    assert db.scalars(select(Metric)).all() == [fresh_metric]
    assert db.scalars(select(MetricVolume)).all() == []
    assert len(db.scalars(select(UserSession)).all()) == 1
