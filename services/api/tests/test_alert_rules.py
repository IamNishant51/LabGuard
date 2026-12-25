"""Alert-rule tests (M7): create/update/enable, validation, RBAC, isolation."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.models import AuditLog, LabMembership, Role
from tests.conftest import login, make_user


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


def _rule_body(lab_id: str, **overrides) -> dict:
    body = {
        "lab_id": lab_id,
        "name": "CPU hot",
        "metric": "cpu",
        "threshold": 90.0,
        "consecutive_samples": 3,
        "severity": "critical",
    }
    body.update(overrides)
    return body


def _audits(db: Session, action: str) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == action)))


def test_create_lab_rule_and_audit(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    response = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"]))
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["lab_id"] == lab["id"]
    assert body["device_id"] is None
    assert body["metric"] == "cpu" and body["operator"] == "gt"
    assert body["threshold"] == 90.0 and body["consecutive_samples"] == 3
    assert body["severity"] == "critical" and body["is_enabled"] is True
    assert set(body) == {
        "id",
        "lab_id",
        "device_id",
        "name",
        "metric",
        "operator",
        "threshold",
        "consecutive_samples",
        "severity",
        "is_enabled",
        "created_at",
        "updated_at",
    }
    rows = _audits(db, "alert_rule.created")
    assert len(rows) == 1 and rows[0].entity_id == body["id"]


def test_create_device_scoped_rule(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    device = _device(client, lab["id"])
    response = client.post(
        "/api/v1/alert-rules", json=_rule_body(lab["id"], device_id=device["id"])
    )
    assert response.status_code == 201, response.text
    assert response.json()["device_id"] == device["id"]


def test_create_rule_validation(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    for bad in (
        {"metric": "bandwidth"},
        {"operator": "lt"},
        {"severity": "urgent"},
        {"threshold": 101.0},
        {"consecutive_samples": 11},
        {"metric": "presence", "threshold": 0},
        {"metric": "presence", "threshold": 60, "consecutive_samples": 3},
    ):
        response = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"], **bad))
        assert response.status_code == 422, (bad, response.text)
    assert _audits(db, "alert_rule.created") == []


def test_non_finite_alert_rule_thresholds_return_422(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    for value in ("NaN", "Infinity", "-Infinity"):
        response = client.post(
            "/api/v1/alert-rules",
            content=(
                f'{{"lab_id":"{lab["id"]}","name":"CPU hot","metric":"cpu",'
                f'"threshold":{value},"consecutive_samples":3,"severity":"critical"}}'
            ),
            headers={"Content-Type": "application/json"},
        )
        assert response.status_code == 422, response.text

    created_response = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"]))
    assert created_response.status_code == 201, created_response.text
    for value in ("NaN", "Infinity", "-Infinity"):
        response = client.patch(
            f"/api/v1/alert-rules/{created_response.json()['id']}",
            content=f'{{"threshold":{value}}}',
            headers={"Content-Type": "application/json"},
        )
        assert response.status_code == 422, response.text


def test_create_rule_device_lab_mismatch(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab_a = _lab(client, "Lab A")
    lab_b = _lab(client, "Lab B")
    device_b = _device(client, lab_b["id"])
    response = client.post(
        "/api/v1/alert-rules",
        json=_rule_body(lab_a["id"], device_id=device_b["id"]),
    )
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "RULE_DEVICE_MISMATCH"


def test_update_rule_and_enable_audit(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    rule_id = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"])).json()["id"]
    response = client.patch(f"/api/v1/alert-rules/{rule_id}", json={"name": "CPU blaze"})
    assert response.status_code == 200, response.text
    assert response.json()["name"] == "CPU blaze"
    assert len(_audits(db, "alert_rule.updated")) == 1

    response = client.patch(f"/api/v1/alert-rules/{rule_id}", json={"is_enabled": False})
    assert response.status_code == 200 and response.json()["is_enabled"] is False
    assert len(_audits(db, "alert_rule.disabled")) == 1

    response = client.patch(f"/api/v1/alert-rules/{rule_id}", json={"is_enabled": True})
    assert response.status_code == 200 and response.json()["is_enabled"] is True
    assert len(_audits(db, "alert_rule.enabled")) == 1

    # No-op patch writes no audit row.
    before = len(_audits(db, "alert_rule.updated"))
    response = client.patch(f"/api/v1/alert-rules/{rule_id}", json={})
    assert response.status_code == 200, response.text
    assert len(_audits(db, "alert_rule.updated")) == before


def test_update_rule_validation(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    cpu_id = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"])).json()["id"]
    response = client.patch(f"/api/v1/alert-rules/{cpu_id}", json={"threshold": 150.0})
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "INVALID_THRESHOLD"
    presence_id = client.post(
        "/api/v1/alert-rules",
        json=_rule_body(
            lab["id"],
            name="Gone quiet",
            metric="presence",
            threshold=600,
            consecutive_samples=1,
        ),
    ).json()["id"]
    response = client.patch(f"/api/v1/alert-rules/{presence_id}", json={"consecutive_samples": 2})
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "INVALID_CONSECUTIVE_SAMPLES"


def test_rule_rbac_viewer_staff_read_only(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    rule_id = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"])).json()["id"]
    viewer = make_user(db, email="viewer@college.example", role=Role.VIEWER)
    staff = make_user(db, email="staff@college.example", role=Role.STAFF)
    db.add_all(
        [
            LabMembership(user_id=viewer.id, lab_id=uuid.UUID(lab["id"]), role=Role.VIEWER),
            LabMembership(user_id=staff.id, lab_id=uuid.UUID(lab["id"]), role=Role.STAFF),
        ]
    )
    db.flush()
    for email in ("viewer@college.example", "staff@college.example"):
        login(client, email, "password-1234-abcdef")
        assert client.get("/api/v1/alert-rules").status_code == 200
        assert client.get(f"/api/v1/alert-rules/{rule_id}").status_code == 200
        response = client.post("/api/v1/alert-rules", json=_rule_body(lab["id"]))
        assert response.status_code == 403, (email, response.text)
        response = client.patch(f"/api/v1/alert-rules/{rule_id}", json={"name": "x"})
        assert response.status_code == 403, (email, response.text)
    assert _audits(db, "alert_rule.created") != []


def test_rule_lab_isolation_and_masking(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab_a = _lab(client, "Lab A")
    lab_b = _lab(client, "Lab B")
    rule_b = client.post("/api/v1/alert-rules", json=_rule_body(lab_b["id"])).json()
    member = make_user(db, email="member@college.example", role=Role.STAFF)
    db.add(LabMembership(user_id=member.id, lab_id=uuid.UUID(lab_a["id"]), role=Role.STAFF))
    db.flush()
    login(client, member.email, "password-1234-abcdef")

    response = client.get(f"/api/v1/alert-rules/{rule_b['id']}")
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "ALERT_RULE_NOT_FOUND"
    response = client.get("/api/v1/alert-rules", params={"lab_id": lab_b["id"]})
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "LAB_NOT_FOUND"
    response = client.get("/api/v1/alert-rules", params={"lab_id": lab_a["id"]})
    assert response.status_code == 200 and response.json()["total"] == 0
    response = client.get("/api/v1/alert-rules/not-a-uuid")
    assert response.status_code == 422, response.text
