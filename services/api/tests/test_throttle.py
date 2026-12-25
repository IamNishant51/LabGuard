"""Ingestion/export throttle tests (M9): generous budgets, 429 past the cap."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from labguard_api.models import Role
from labguard_api.routers import auth
from labguard_api.throttle import (
    EXPORT_MAX_PER_USER,
    HEARTBEAT_MAX_PER_DEVICE,
    reset_throttles,
)
from tests.conftest import login, make_user


def _setup(client: TestClient, db: Session) -> dict:
    reset_throttles()
    make_user(db, email="admin-thr@college.example", role=Role.ADMIN)
    db.commit()
    login(client, "admin-thr@college.example", "password-1234-abcdef")
    lab = client.post("/api/v1/labs", json={"name": "Throttle Lab"}).json()
    tokens = []
    for hostname in ("thr-pc-01", "thr-pc-02"):
        device = client.post(
            "/api/v1/devices", json={"lab_id": lab["id"], "hostname": hostname}
        ).json()
        tokens.append(
            client.post(f"/api/v1/devices/{device['id']}/enrollment-token").json()["token"]
        )
    return {"tokens": tokens}


def _beat(client: TestClient, token: str) -> int:
    return client.post(
        "/api/v1/agent/heartbeat",
        headers={"Authorization": f"Bearer {token}"},
        json={"metrics": {"cpu_percent": 10.0, "memory_percent": 10.0}},
    ).status_code


def test_heartbeat_budget_then_429(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    token, other = ctx["tokens"]
    for _ in range(HEARTBEAT_MAX_PER_DEVICE):
        assert _beat(client, token) == 200
    flooded = client.post(
        "/api/v1/agent/heartbeat",
        headers={"Authorization": f"Bearer {token}"},
        json={"metrics": {"cpu_percent": 10.0, "memory_percent": 10.0}},
    )
    assert flooded.status_code == 429
    assert flooded.json()["error"]["code"] == "RATE_LIMITED"
    # A sibling device keeps its own budget.
    assert _beat(client, other) == 200
    reset_throttles()
    assert _beat(client, token) == 200


def test_export_budget_then_429(client: TestClient, db: Session) -> None:
    _setup(client, db)
    for _ in range(EXPORT_MAX_PER_USER):
        assert client.get("/api/v1/reports/incidents.csv").status_code == 200
    flooded = client.get("/api/v1/reports/incidents.csv")
    assert flooded.status_code == 429
    assert flooded.json()["error"]["code"] == "RATE_LIMITED"
    reset_throttles()
    assert client.get("/api/v1/reports/incidents.csv").status_code == 200


def test_expired_throttle_keys_are_evicted(monkeypatch) -> None:
    now = 100.0
    monkeypatch.setattr(auth.time, "monotonic", lambda: now)
    auth.reset_login_attempts()
    assert auth._login_allowed("old-ip") is True
    assert "old-ip" in auth._attempts

    monkeypatch.setattr("labguard_api.throttle.time.monotonic", lambda: now)
    reset_throttles()
    from labguard_api.throttle import _allowed, _buckets

    assert _allowed("heartbeat", "old-device", 1, 60) is True
    assert ("heartbeat", "old-device") in _buckets

    now = 161.0
    assert auth._login_allowed("new-ip") is True
    assert "old-ip" not in auth._attempts
    assert _allowed("heartbeat", "new-device", 1, 60) is True
    assert ("heartbeat", "old-device") not in _buckets
