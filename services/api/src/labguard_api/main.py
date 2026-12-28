"""LabGuard central API.

M4: health probe, auth, lab scoping, device identity/management, per-device
enrollment credentials, and agent heartbeat ingestion. M7 adds alert rules
(M7.2), alert evaluation/lifecycle reads (M7.3), and incident management
(M7.4).
"""

import asyncio
import math
import os
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from labguard_api.errors import ApiError, api_error_handler
from labguard_api.routers import (
    agent,
    alert_rules,
    alerts,
    audit_logs,
    auth,
    dashboard,
    devices,
    incidents,
    labs,
    reports,
    users,
)
from labguard_api.services.presence_loop import lifespan

MAX_REQUEST_BODY_BYTES = 256 * 1024
# Must stay below the database pool (SQLAlchemy default: 5 + 10 overflow), so
# every admitted request gets a connection and the presence loop still has one.
MAX_CONCURRENT_REQUESTS = 12


def cors_origins() -> list[str]:
    """Allowed browser origins for cookie-authenticated dashboard calls.

    Configured via ``CORS_ORIGINS`` (comma-separated). The default covers
    local development only (Next.js on localhost/127.0.0.1 port 3000);
    production must set the real frontend origin. ``*`` is never used
    together with credentials.
    """
    raw = os.environ.get("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _safe_validation_value(value: Any) -> Any:
    if isinstance(value, float) and not math.isfinite(value):
        return repr(value)
    if isinstance(value, dict):
        return {str(key): _safe_validation_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe_validation_value(item) for item in value]
    if value is None or isinstance(value, (str, int, bool, float)):
        return value
    return str(value)


async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    """Return JSON-safe 422 details, including for non-finite numeric input."""
    return JSONResponse(
        status_code=422,
        content={"detail": _safe_validation_value(exc.errors())},
    )


class MaxRequestBodyMiddleware:
    """Reject oversized API bodies before application parsing allocates them."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_REQUEST_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope.get("path", "").startswith("/api/"):
            await self.app(scope, receive, send)
            return

        content_length = next(
            (
                value
                for key, value in scope.get("headers", [])
                if key.lower() == b"content-length"
            ),
            None,
        )
        if content_length is not None:
            try:
                if int(content_length) > self.max_bytes:
                    await JSONResponse(
                        status_code=413,
                        content={
                            "error": {
                                "code": "REQUEST_TOO_LARGE",
                                "message": "Request body is too large.",
                            }
                        },
                    )(scope, receive, send)
                    return
            except ValueError:
                pass

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    raise RequestBodyTooLarge
            return message

        try:
            await self.app(scope, limited_receive, send)
        except RequestBodyTooLarge:
            await JSONResponse(
                status_code=413,
                content={
                    "error": {
                        "code": "REQUEST_TOO_LARGE",
                        "message": "Request body is too large.",
                    }
                },
            )(scope, receive, send)


class RequestBodyTooLarge(Exception):
    pass


class ConcurrencyLimitMiddleware:
    """Queue API requests beyond the number the database pool can serve.

    A request keeps its connection while it waits for a worker thread. Without
    this cap a whole lab checking in at once fills the threads with requests
    waiting for a connection, and everything stalls until the pool times out.
    """

    def __init__(self, app: ASGIApp, limit: int = MAX_CONCURRENT_REQUESTS) -> None:
        self.app = app
        self._slots = asyncio.Semaphore(limit)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope.get("path", "").startswith("/api/"):
            await self.app(scope, receive, send)
            return

        # Read the (size-limited) body first so a slow sender never holds a slot.
        body: list[Message] = []
        while True:
            message = await receive()
            body.append(message)
            if message["type"] != "http.request" or not message.get("more_body", False):
                break

        async def replay() -> Message:
            return body.pop(0) if body else await receive()

        async with self._slots:
            await self.app(scope, replay, send)


class ApiSecurityHeadersMiddleware:
    """Apply non-cacheable, browser-hardening headers to API responses."""

    _headers = {
        b"x-content-type-options": b"nosniff",
        b"x-frame-options": b"DENY",
        b"referrer-policy": b"strict-origin-when-cross-origin",
        b"cache-control": b"no-store",
    }

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope.get("path", "").startswith("/api/"):
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {key.lower() for key, _value in headers}
                headers.extend(
                    (key, value) for key, value in self._headers.items() if key not in present
                )
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)


def create_app() -> FastAPI:
    production = os.environ.get("APP_ENV", "development").strip().lower() == "production"
    application = FastAPI(
        title="LabGuard API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )
    # Last added runs first: the size limit wraps the queue.
    application.add_middleware(ConcurrencyLimitMiddleware)
    application.add_middleware(MaxRequestBodyMiddleware)
    application.add_middleware(ApiSecurityHeadersMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        max_age=600,
    )
    application.add_exception_handler(ApiError, api_error_handler)  # type: ignore[arg-type]
    application.add_exception_handler(
        RequestValidationError, validation_error_handler  # type: ignore[arg-type]
    )
    application.include_router(auth.router)
    application.include_router(users.router)
    application.include_router(labs.router)
    application.include_router(devices.router)
    application.include_router(agent.router)
    application.include_router(alert_rules.router)
    application.include_router(alerts.router)
    application.include_router(dashboard.router)
    application.include_router(incidents.router)
    application.include_router(reports.router)
    application.include_router(audit_logs.router)

    @application.get("/api/v1/health")
    def health() -> dict[str, str]:
        """Liveness probe. Returns server time (UTC); never secrets or credentials."""
        return {
            "status": "ok",
            "server_time": datetime.now(timezone.utc).isoformat(),
            "version": application.version,
        }

    return application


app = create_app()
