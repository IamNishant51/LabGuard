"""Background presence sweep (ADR-015).

A PC that goes offline sends nothing, so heartbeats alone can never raise a
"PC offline" alert. This loop runs the same bounded ``sweep_presence`` that
``POST /api/v1/alerts/presence-sweep`` exposes, on a timer, inside the API
process (single API process, same assumption as the throttles in ADR-007).
"""

import asyncio
import contextlib
import logging
import math
import os
from collections.abc import AsyncIterator
from datetime import datetime, timezone

from fastapi import FastAPI

from labguard_api.database import get_session_factory
from labguard_api.services.alert_evaluator import sweep_presence

log = logging.getLogger(__name__)

DEFAULT_SWEEP_SECONDS = 30.0
MIN_SWEEP_SECONDS = 5.0


def sweep_interval() -> float:
    """Seconds between sweeps from ``LABGUARD_PRESENCE_SWEEP_SECONDS``; 0 disables."""
    raw = os.environ.get("LABGUARD_PRESENCE_SWEEP_SECONDS", "").strip()
    if not raw:
        return DEFAULT_SWEEP_SECONDS
    try:
        value = float(raw)
    except ValueError:
        value = math.nan
    if not math.isfinite(value):
        log.warning("LABGUARD_PRESENCE_SWEEP_SECONDS is not a number; using the default.")
        return DEFAULT_SWEEP_SECONDS
    return max(value, MIN_SWEEP_SECONDS) if value > 0 else 0.0


def sweep_once() -> dict[str, int]:
    """Run one sweep over every lab in its own transaction."""
    with get_session_factory().begin() as db:
        return sweep_presence(db, datetime.now(timezone.utc))


async def _loop(interval: float) -> None:
    while True:
        await asyncio.sleep(interval)
        try:
            await asyncio.to_thread(sweep_once)
        except Exception:
            # One failed sweep (e.g. database restart) must not end the loop.
            log.exception("presence sweep failed; retrying in %.0fs", interval)


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    interval = sweep_interval()
    task = asyncio.create_task(_loop(interval)) if interval > 0 else None
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
