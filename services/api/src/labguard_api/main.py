"""LabGuard central API.

M4: health probe, auth, lab scoping, device identity/management, per-device
enrollment credentials, and agent heartbeat ingestion. M7 adds alert rules
(M7.2), alert evaluation/lifecycle reads (M7.3), and incident management
(M7.4).
"""

import os
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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


def cors_origins() -> list[str]:
    """Allowed browser origins for cookie-authenticated dashboard calls.

    Configured via ``CORS_ORIGINS`` (comma-separated). The default covers
    local development only (Next.js on localhost/127.0.0.1 port 3000);
    production must set the real frontend origin. ``*`` is never used
    together with credentials.
    """
    raw = os.environ.get("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


app = FastAPI(title="LabGuard API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
    max_age=600,
)
app.add_exception_handler(ApiError, api_error_handler)  # type: ignore[arg-type]
app.include_router(auth.router)
app.include_router(users.router)
app.include_router(labs.router)
app.include_router(devices.router)
app.include_router(agent.router)
app.include_router(alert_rules.router)
app.include_router(alerts.router)
app.include_router(dashboard.router)
app.include_router(incidents.router)
app.include_router(reports.router)
app.include_router(audit_logs.router)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    """Liveness probe. Returns server time (UTC); never secrets or credentials."""
    return {
        "status": "ok",
        "server_time": datetime.now(timezone.utc).isoformat(),
        "version": app.version,
    }
