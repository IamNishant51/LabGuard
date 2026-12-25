"""Sliding-window throttles (M9): heartbeat ingestion and CSV export.

Per-process in-memory buckets, same deployment assumption as the login
throttle (ADR-007: single API process). Limits are generous on purpose:
a healthy agent sends at most every 10 s (≤6/min), and exports are
human clicks — the caps bite only runaway loops and scrapers, never
normal use. Pre-authentication floods stay a reverse-proxy concern.
"""

import time
from collections import defaultdict, deque

HEARTBEAT_WINDOW_SECONDS = 60
HEARTBEAT_MAX_PER_DEVICE = 120
EXPORT_WINDOW_SECONDS = 60
EXPORT_MAX_PER_USER = 30
MAX_THROTTLE_KEYS = 10_000

_buckets: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def _allowed(scope: str, key: str, limit: int, window: int) -> bool:
    now = time.monotonic()
    for candidate, queue in list(_buckets.items()):
        while queue and queue[0] <= now - window:
            queue.popleft()
        if not queue:
            del _buckets[candidate]
    bucket_key = (scope, key)
    if bucket_key not in _buckets and len(_buckets) >= MAX_THROTTLE_KEYS:
        return False
    queue = _buckets[bucket_key]
    if len(queue) >= limit:
        return False
    queue.append(now)
    return True


def heartbeat_allowed(device_id: object) -> bool:
    """One authenticated device's ingestion budget for the current window."""
    return _allowed("heartbeat", str(device_id), HEARTBEAT_MAX_PER_DEVICE, HEARTBEAT_WINDOW_SECONDS)


def export_allowed(user_id: object) -> bool:
    """One staff account's CSV-export budget for the current window."""
    return _allowed("export", str(user_id), EXPORT_MAX_PER_USER, EXPORT_WINDOW_SECONDS)


def reset_throttles() -> None:
    """Test hook: clear the in-memory throttles."""
    _buckets.clear()
