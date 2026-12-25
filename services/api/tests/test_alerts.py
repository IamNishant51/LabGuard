"""Alert lifecycle tests (M7.3): heartbeat-driven evaluation, API, presence."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from labguard_api.models import Alert, AuditLog, Device, LabMembership, Metric, Role
from tests.conftest import login, make_user

ALERT_KEYS = {
    "id",
    "rule_id",
    "lab_id",
    "device_id",
    "triggered_value",
    "threshold",
    "severity",
    "state",
    "opened_at",
    "acknowledged_at",
    "acknowledged_by",
    "resolved_at",
    "resolved_by",
    "updated_at",
}


def _login_as(client: TestClient, db: Session, email: str, role: str) -> None:
    make_user(db, email=email, role=role)
    login(client, email, "password-1234-abcdef")


def _lab(client: TestClient, name: str = "Physics Lab") -> dict:
    response = client.post("/api/v1/labs", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def _device(client: TestClient, lab_id: str, hostname: str = "lab-pc-01") -> dict:
    response = client.post("/api/v1/devices", json={"lab_id": lab_id, "hostname": hostname})
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client: TestClient, device_id: str) -> str:
    response = client.post(f"/api/v1/devices/{device_id}/enrollment-token")
    assert response.status_code == 201, response.text
    return response.json()["token"]


def _metrics(cpu: float = 24.8, disk: float | None = None) -> dict:
    body: dict = {"cpu_percent": cpu, "memory_percent": 68.2}
    if disk is not None:
        body["disk_percent"] = disk
    return body


def _beat(token: str, cpu: float = 24.8, disk: float | None = None) -> dict:
    return {
        "headers": {"Authorization": f"Bearer {token}"},
        "json": {"metrics": _metrics(cpu, disk)},
    }


def _rule(client: TestClient, lab_id: str, **overrides) -> dict:
    body = {
        "lab_id": lab_id,
        "name": "CPU hot",
        "metric": "cpu",
        "threshold": 90.0,
        "consecutive_samples": 3,
        "severity": "critical",
    }
    body.update(overrides)
    response = client.post("/api/v1/alert-rules", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def _alerts(client: TestClient, **params) -> dict:
    response = client.get("/api/v1/alerts", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _audits(db: Session, action: str) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == action)))


def _setup_device(client: TestClient, db: Session) -> tuple[dict, dict, str]:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    device = _device(client, lab["id"])
    return lab, device, _issue(client, device["id"])


def test_presence_sweep_query_count_is_bounded(client: TestClient, db: Session) -> None:
    _login_as(client, db, "sweep-admin@college.example", Role.ADMIN)
    lab = _lab(client, "Sweep Lab")
    for index in range(10):
        _device(client, lab["id"], f"sweep-pc-{index:02d}")
    _rule(client, lab["id"], metric="presence", threshold=1, consecutive_samples=1)

    statements: list[str] = []
    bind = db.get_bind()

    def collect_sql(*args) -> None:
        statements.append(args[2])

    event.listen(bind, "before_cursor_execute", collect_sql)
    try:
        response = client.post("/api/v1/alerts/presence-sweep", params={"lab_id": lab["id"]})
    finally:
        event.remove(bind, "before_cursor_execute", collect_sql)
    assert response.status_code == 200, response.text
    assert response.json()["evaluated_devices"] == 10
    assert len(statements) <= 30


def test_lifecycle_open_sustain_resolve_reopen(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"])

    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    assert _alerts(client)["total"] == 0  # condition false: no alert

    for cpu in (95.0, 93.0):
        assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=cpu)).status_code == 200
    assert _alerts(client)["total"] == 0  # fewer than N samples: no alert

    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=91.0)).status_code == 200
    page = _alerts(client)
    assert page["total"] == 1
    opened = page["items"][0]
    assert opened["state"] == "open"
    assert opened["triggered_value"] == 91.0 and opened["threshold"] == 90.0
    assert opened["severity"] == "critical"
    assert opened["rule_id"] and opened["device_id"] == device["id"]
    assert opened["lab_id"] == lab["id"]
    assert set(opened) == ALERT_KEYS  # secret-free, exact shape

    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=92.0)).status_code == 200
    sustained = _alerts(client)
    assert sustained["total"] == 1  # sustained breach keeps the single alert
    assert sustained["items"][0]["id"] == opened["id"]

    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    resolved = _alerts(client)
    assert resolved["items"][0]["state"] == "resolved"
    assert resolved["items"][0]["id"] == opened["id"]
    assert resolved["items"][0]["resolved_at"] is not None
    assert resolved["items"][0]["resolved_by"] is None  # automatic recovery
    assert resolved["items"][0]["triggered_value"] == 91.0  # firing value kept

    for cpu in (95.0, 94.0, 93.0):
        assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=cpu)).status_code == 200
    reopened = _alerts(client, state="open")
    assert reopened["total"] == 1  # a new OPEN alert, never the resolved row
    assert reopened["items"][0]["id"] != opened["id"]


def test_null_breaks_consecutive_sequence(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(
        client,
        lab["id"],
        name="Disk full",
        metric="disk",
        threshold=80.0,
        consecutive_samples=2,
    )
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, disk=85.0)).status_code == 200
    assert client.post("/api/v1/agent/heartbeat", **_beat(token)).status_code == 200  # no disk
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, disk=85.0)).status_code == 200
    assert _alerts(client)["total"] == 0  # null reset the run twice
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, disk=86.0)).status_code == 200
    assert _alerts(client)["total"] == 1


def test_disk_rule_triggers_and_recovers_from_volumes(client: TestClient, db: Session) -> None:
    lab, _device, token = _setup_device(client, db)
    _rule(
        client,
        lab["id"],
        name="Volume full",
        metric="disk",
        threshold=80.0,
        consecutive_samples=2,
    )

    def _vol_beat(c_pct: float, d_pct: float) -> dict:
        return {
            "headers": {"Authorization": f"Bearer {token}"},
            "json": {
                "metrics": {
                    "cpu_percent": 15.0,
                    "memory_percent": 40.0,
                    "volumes": [
                        {"label": "C:", "disk_percent": c_pct, "used_bytes": 100, "total_bytes": 200},
                        {"label": "D:", "disk_percent": d_pct, "used_bytes": 100, "total_bytes": 200},
                    ],
                }
            },
        }

    # Max volume (88.5%) breaches for 2 consecutive beats even with top-level disk_percent=None.
    assert client.post("/api/v1/agent/heartbeat", **_vol_beat(45.0, 88.5)).status_code == 200
    assert _alerts(client)["total"] == 0
    assert client.post("/api/v1/agent/heartbeat", **_vol_beat(50.0, 91.0)).status_code == 200
    alerts = _alerts(client)
    assert alerts["total"] == 1
    assert alerts["items"][0]["triggered_value"] == 91.0
    assert alerts["items"][0]["state"] == "open"

    # Dropping all volumes below threshold auto-resolves the alert.
    assert client.post("/api/v1/agent/heartbeat", **_vol_beat(50.0, 60.0)).status_code == 200
    assert _alerts(client, state="open")["total"] == 0
    assert _alerts(client, state="resolved")["total"] == 1


def test_non_violation_resets_sequence(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"])
    for cpu in (95.0, 93.0, 85.0, 91.0):
        assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=cpu)).status_code == 200
    assert _alerts(client)["total"] == 0  # 85 reset the run; final 91 stands alone


def test_heartbeat_evaluates_only_relevant_rules(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    other = _device(client, lab["id"], "lab-pc-02")
    _rule(client, lab["id"], name="Lab CPU", threshold=90.0, consecutive_samples=1)
    _rule(
        client,
        lab["id"],
        name="Other box",
        device_id=other["id"],
        threshold=90.0,
        consecutive_samples=1,
    )
    _rule(
        client,
        lab["id"],
        name="Memory",
        metric="memory",
        threshold=90.0,
        consecutive_samples=1,
    )
    _rule(
        client,
        lab["id"],
        name="Disabled CPU",
        threshold=10.0,
        consecutive_samples=1,
        is_enabled=False,
    )
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=95.0)).status_code == 200
    page = _alerts(client)
    assert page["total"] == 1  # only the lab-wide CPU rule fired
    assert page["items"][0]["rule_id"] is not None
    assert page["items"][0]["triggered_value"] == 95.0


def test_heartbeat_persists_and_writes_no_alert_audit(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"], threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    rows = list(db.scalars(select(Metric).where(Metric.device_id == uuid.UUID(device["id"]))))
    assert len(rows) == 1 and rows[0].cpu_percent == 50.0
    assert _alerts(client)["total"] == 1
    assert _audits(db, "alert.acknowledged") == []
    assert _audits(db, "alert.resolved") == []


def test_acknowledge_and_manual_resolve(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"], threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    alert_id = _alerts(client)["items"][0]["id"]

    response = client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["state"] == "acknowledged"
    assert body["acknowledged_at"] is not None and body["acknowledged_by"] is not None
    assert set(body) == ALERT_KEYS
    rows = _audits(db, "alert.acknowledged")
    assert len(rows) == 1 and rows[0].entity_id == alert_id

    response = client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    assert response.status_code == 409, response.text
    assert response.json()["error"]["code"] == "INVALID_STATE_TRANSITION"

    response = client.post(f"/api/v1/alerts/{alert_id}/resolve")
    assert response.status_code == 200, response.text
    resolved = response.json()
    assert resolved["state"] == "resolved" and resolved["resolved_at"] is not None
    assert resolved["resolved_by"] is not None  # manual: the operator
    assert len(_audits(db, "alert.resolved")) == 1

    for action in ("acknowledge", "resolve"):
        response = client.post(f"/api/v1/alerts/{alert_id}/{action}")
        assert response.status_code == 409, (action, response.text)
        assert response.json()["error"]["code"] == "INVALID_STATE_TRANSITION"


def test_acknowledged_alert_auto_resolves_on_recovery(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"], threshold=90.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=95.0)).status_code == 200
    alert_id = _alerts(client)["items"][0]["id"]
    assert client.post(f"/api/v1/alerts/{alert_id}/acknowledge").status_code == 200
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    recovered = _alerts(client)["items"][0]
    assert recovered["state"] == "resolved" and recovered["resolved_by"] is None


def test_alert_rbac_and_masking(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"], threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    alert_id = _alerts(client)["items"][0]["id"]

    viewer = make_user(db, email="viewer@college.example", role=Role.VIEWER)
    staff = make_user(db, email="staff@college.example", role=Role.STAFF)
    outsider = make_user(db, email="outsider@college.example", role=Role.STAFF)
    db.add_all(
        [
            LabMembership(user_id=viewer.id, lab_id=uuid.UUID(lab["id"]), role=Role.VIEWER),
            LabMembership(user_id=staff.id, lab_id=uuid.UUID(lab["id"]), role=Role.STAFF),
        ]
    )
    db.flush()

    login(client, viewer.email, "password-1234-abcdef")
    assert client.get("/api/v1/alerts").status_code == 200
    assert client.get(f"/api/v1/alerts/{alert_id}").status_code == 200
    for action in ("acknowledge", "resolve"):
        response = client.post(f"/api/v1/alerts/{alert_id}/{action}")
        assert response.status_code == 403, (action, response.text)
    response = client.post("/api/v1/alerts/presence-sweep", params={"lab_id": lab["id"]})
    assert response.status_code == 403, response.text

    login(client, staff.email, "password-1234-abcdef")
    assert client.post(f"/api/v1/alerts/{alert_id}/acknowledge").status_code == 200
    assert (
        client.post("/api/v1/alerts/presence-sweep", params={"lab_id": lab["id"]}).status_code
        == 200
    )

    login(client, outsider.email, "password-1234-abcdef")
    response = client.get(f"/api/v1/alerts/{alert_id}")
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "ALERT_NOT_FOUND"
    response = client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    assert response.status_code == 404, response.text
    response = client.get("/api/v1/alerts", params={"lab_id": lab["id"]})
    assert response.status_code == 404, response.text


def test_alert_list_filters_pagination_and_validation(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    other = _device(client, lab["id"], "lab-pc-02")
    rule = _rule(client, lab["id"], threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    alert = _alerts(client)["items"][0]

    assert _alerts(client, lab_id=lab["id"])["total"] == 1
    assert _alerts(client, device_id=device["id"])["total"] == 1
    assert _alerts(client, device_id=other["id"])["total"] == 0
    assert _alerts(client, rule_id=rule["id"])["total"] == 1
    assert _alerts(client, state="open")["total"] == 1
    assert _alerts(client, state="resolved")["total"] == 0
    assert _alerts(client, severity="critical")["total"] == 1
    assert _alerts(client, severity="info")["total"] == 0

    page = _alerts(client, page_size=1, page=1)
    assert page["total"] == 1 and len(page["items"]) == 1
    assert page["items"][0]["id"] == alert["id"]

    for params in ({"state": "firing"}, {"severity": "urgent"}):
        response = client.get("/api/v1/alerts", params=params)
        assert response.status_code == 422, (params, response.text)
        assert response.json()["error"]["code"] == "INVALID_FILTER"
    assert client.get("/api/v1/alerts/not-a-uuid").status_code == 422
    assert client.get(f"/api/v1/alerts/{uuid.uuid4()}").status_code == 404


def test_presence_sweep_opens_for_quiet_and_never_seen(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    quiet = _device(client, lab["id"], "quiet-pc")
    fresh = _device(client, lab["id"], "fresh-pc")
    silent = _device(client, lab["id"], "silent-pc")  # never reported
    fresh_token = _issue(client, fresh["id"])
    assert client.post("/api/v1/agent/heartbeat", **_beat(fresh_token)).status_code == 200
    response = client.post(
        "/api/v1/alert-rules",
        json={
            "lab_id": lab["id"],
            "name": "Gone quiet",
            "metric": "presence",
            "threshold": 600,
            "consecutive_samples": 1,
            "severity": "warning",
        },
    )
    assert response.status_code == 201, response.text

    stored = db.get(Device, uuid.UUID(quiet["id"]))
    assert stored is not None
    stored.last_seen_at = datetime.now(timezone.utc) - timedelta(seconds=700)
    db.flush()

    response = client.post("/api/v1/alerts/presence-sweep", params={"lab_id": lab["id"]})
    assert response.status_code == 200, response.text
    assert response.json() == {"evaluated_devices": 3, "opened": 2, "resolved": 0}

    opened = _alerts(client, state="open")
    assert opened["total"] == 2
    by_device = {item["device_id"]: item for item in opened["items"]}
    assert by_device[quiet["id"]]["triggered_value"] == pytest.approx(700.0, abs=30.0)
    assert by_device[silent["id"]]["triggered_value"] is None
    assert fresh["id"] not in by_device

    # Repeating the sweep is idempotent: no duplicate active alerts.
    response = client.post("/api/v1/alerts/presence-sweep", params={"lab_id": lab["id"]})
    assert response.json() == {"evaluated_devices": 3, "opened": 0, "resolved": 0}
    assert _alerts(client, state="open")["total"] == 2


def test_presence_recovery_via_heartbeat_and_sweep(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    device = _device(client, lab["id"])
    token = _issue(client, device["id"])
    response = client.post(
        "/api/v1/alert-rules",
        json={
            "lab_id": lab["id"],
            "name": "Gone quiet",
            "metric": "presence",
            "threshold": 600,
            "consecutive_samples": 1,
            "severity": "warning",
        },
    )
    assert response.status_code == 201, response.text

    stored = db.get(Device, uuid.UUID(device["id"]))
    assert stored is not None
    stored.last_seen_at = datetime.now(timezone.utc) - timedelta(seconds=700)
    db.flush()
    assert client.post("/api/v1/alerts/presence-sweep").status_code == 200
    assert _alerts(client, state="open")["total"] == 1

    # A fresh heartbeat recovers the alert without any sweep.
    assert client.post("/api/v1/agent/heartbeat", **_beat(token)).status_code == 200
    recovered = _alerts(client)["items"][0]
    assert recovered["state"] == "resolved" and recovered["resolved_by"] is None

    # Stale (but within-threshold) devices never open alerts.
    stored = db.get(Device, uuid.UUID(device["id"]))
    assert stored is not None
    stored.last_seen_at = datetime.now(timezone.utc) - timedelta(seconds=300)
    db.flush()
    assert client.post("/api/v1/agent/heartbeat", **_beat(token)).status_code == 200
    response = client.post("/api/v1/alerts/presence-sweep")
    assert response.json()["resolved"] == 0
    assert _alerts(client, state="open")["total"] == 0


def test_unscoped_sweep_requires_admin(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    staff = make_user(db, email="staff@college.example", role=Role.STAFF)
    db.add(LabMembership(user_id=staff.id, lab_id=uuid.UUID(lab["id"]), role=Role.STAFF))
    db.flush()
    login(client, staff.email, "password-1234-abcdef")
    response = client.post("/api/v1/alerts/presence-sweep")
    assert response.status_code == 403, response.text


def test_alert_bodies_carry_no_secrets(client: TestClient, db: Session) -> None:
    lab, device, token = _setup_device(client, db)
    _rule(client, lab["id"], threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    raw = str(_alerts(client))
    for needle in ("token", "hash", "password", "secret", "credential"):
        assert needle not in raw.lower()
    stored = db.scalars(select(Alert)).first()
    assert stored is not None and stored.triggered_value == 50.0


def test_alerts_unattached_filter(client: TestClient, db: Session) -> None:
    lab, _device, token = _setup_device(client, db)
    _rule(client, lab["id"], name="High CPU", threshold=10.0, consecutive_samples=1)
    assert client.post("/api/v1/agent/heartbeat", **_beat(token, cpu=50.0)).status_code == 200
    all_alerts = _alerts(client)
    assert all_alerts["total"] == 1
    alert_id = all_alerts["items"][0]["id"]

    # Attach to an open incident; unattached=true omits it while plain listing keeps it.
    inc = client.post(
        "/api/v1/incidents",
        json={"lab_id": lab["id"], "title": "CPU spike", "severity": "warning", "alert_ids": [alert_id]},
    )
    assert inc.status_code == 201, inc.text
    assert _alerts(client)["total"] == 1
    assert client.get("/api/v1/alerts", params={"unattached": True}).json()["total"] == 0

    # Resolving the incident frees the alert to attach to a future incident.
    res = client.post(f"/api/v1/incidents/{inc.json()['id']}/resolve", json={})
    assert res.status_code == 200, res.text
    assert client.get("/api/v1/alerts", params={"unattached": True}).json()["total"] == 1
