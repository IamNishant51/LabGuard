"""Bounded retention maintenance for telemetry and stale human sessions.

The default mode is a dry run. Destructive deletion requires both ``--apply``
and ``LABGUARD_RETENTION_APPROVED=1`` after the college retention policy has
been approved.
"""

import argparse
import os
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from labguard_api.database import get_session_factory
from labguard_api.models import Metric, MetricVolume, UserSession

DEFAULT_METRIC_DAYS = 30
DEFAULT_REVOKED_SESSION_DAYS = 7


def _cutoffs(metric_days: int, revoked_session_days: int) -> tuple[datetime, datetime]:
    now = datetime.now(timezone.utc)
    return (
        now - timedelta(days=metric_days),
        now - timedelta(days=revoked_session_days),
    )


def retention_counts(
    db: Session, metric_cutoff: datetime, session_cutoff: datetime
) -> dict[str, int]:
    metric_count = db.scalar(
        select(func.count()).select_from(Metric).where(Metric.recorded_at < metric_cutoff)
    ) or 0
    session_count = db.scalar(
        select(func.count())
        .select_from(UserSession)
        .where(
            or_(
                UserSession.expires_at < datetime.now(timezone.utc),
                UserSession.revoked_at < session_cutoff,
            )
        )
    ) or 0
    return {"metrics": int(metric_count), "sessions": int(session_count)}


def prune(db: Session, metric_cutoff: datetime, session_cutoff: datetime) -> dict[str, int]:
    metric_ids = select(Metric.id).where(Metric.recorded_at < metric_cutoff)
    volumes = db.execute(delete(MetricVolume).where(MetricVolume.metric_id.in_(metric_ids)))
    metrics = db.execute(delete(Metric).where(Metric.recorded_at < metric_cutoff))
    sessions = db.execute(
        delete(UserSession).where(
            or_(
                UserSession.expires_at < datetime.now(timezone.utc),
                UserSession.revoked_at < session_cutoff,
            )
        )
    )
    return {
        "metric_volumes": int(volumes.rowcount or 0),
        "metrics": int(metrics.rowcount or 0),
        "sessions": int(sessions.rowcount or 0),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--metric-days", type=int, default=DEFAULT_METRIC_DAYS)
    parser.add_argument("--revoked-session-days", type=int, default=DEFAULT_REVOKED_SESSION_DAYS)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.metric_days < 1 or args.revoked_session_days < 1:
        parser.error("retention periods must be positive whole days")

    metric_cutoff, session_cutoff = _cutoffs(args.metric_days, args.revoked_session_days)
    factory = get_session_factory()
    with factory() as db:
        counts = retention_counts(db, metric_cutoff, session_cutoff)
        if not args.apply:
            print(
                f"dry-run: would delete {counts['metrics']} metrics and "
                f"{counts['sessions']} expired/revoked sessions"
            )
            return
        if os.environ.get("LABGUARD_RETENTION_APPROVED") != "1":
            raise SystemExit(
                "refusing deletion: set LABGUARD_RETENTION_APPROVED=1 after policy approval"
            )
        deleted = prune(db, metric_cutoff, session_cutoff)
        db.commit()
        print(
            f"deleted {deleted['metrics']} metrics, {deleted['metric_volumes']} metric volumes, "
            f"and {deleted['sessions']} sessions"
        )


if __name__ == "__main__":
    main()
