"""A whole lab checking in at once must queue, not exhaust the database pool."""

import asyncio

from sqlalchemy.pool import QueuePool

from labguard_api.main import MAX_CONCURRENT_REQUESTS, ConcurrencyLimitMiddleware


def test_requests_queue_at_the_limit_and_all_finish() -> None:
    running = peak = finished = 0

    async def app(_scope: object, receive: object, _send: object) -> None:
        nonlocal running, peak, finished
        assert (await receive())["body"] == b"hi"  # type: ignore[operator]
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.001)
        running -= 1
        finished += 1

    async def receive() -> dict[str, object]:
        return {"type": "http.request", "body": b"hi", "more_body": False}

    async def slow_receive() -> dict[str, object]:
        await asyncio.sleep(3600)
        raise AssertionError

    async def send(_message: object) -> None:
        return None

    async def run() -> None:
        limited = ConcurrencyLimitMiddleware(app, limit=3)  # type: ignore[arg-type]
        scope = {"type": "http", "path": "/api/v1/agent/heartbeat"}
        # Senders that never finish their body must not use up the slots.
        stuck = [asyncio.create_task(limited(scope, slow_receive, send)) for _ in range(5)]  # type: ignore[arg-type]
        await asyncio.wait_for(
            asyncio.gather(*(limited(scope, receive, send) for _ in range(30))),  # type: ignore[arg-type]
            timeout=5,
        )
        for task in stuck:
            task.cancel()

    asyncio.run(run())
    assert (peak, finished) == (3, 30)


def test_limit_leaves_room_in_the_default_pool() -> None:
    pool = QueuePool(lambda: None)  # type: ignore[arg-type, return-value]
    assert pool.size() + pool._max_overflow > MAX_CONCURRENT_REQUESTS
