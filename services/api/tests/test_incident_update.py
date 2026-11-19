"""Incident update tests (M8.1): PATCH /incidents/{id} title/description/severity."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.audit import METADATA_KEYS
from labguard_api.models import AuditLog, LabMembership, Role
from tests.conftest import login, make_user


def _login_as(client: TestClient, db: Session, email: str, role: str) -> None:
    make_user(db, email=email, role=role)
    db.commit()
    login(client, email, "password-1234-abcdef")


def _login_member(client: TestClient, db: Session, email: str, lab_id: str, lab_role: str) -> None:
    user = make_user(db, email=email, role=Role.VIEWER)
    db.add(LabMembership(user_id=user.id, lab_id=uuid.UUID(lab_id), role=lab_role))
    db.commit()
    login(client, email, "password-1234-abcdef")


def _setup(client: TestClient, db: Session) -> dict:
    """Admin lab with one device, one firing rule, one alert, one incident."""
    _login_as(client, db, "admin-patch@college.example", Role.ADMIN)
    lab = client.post("/api/v1/labs", json={"name": "Patch Lab"}).json()
    device = client.post(
        "/api/v1/devices", json={"lab_id": lab["id"], "hostname": "patch-pc-01"}
    ).json()
    token = client.post(f"/api/v1/devices/{device['id']}/enrollment-token").json()["token"]
    client.post(
        "/api/v1/alert-rules",
        json={
            "lab_id": lab["id"],
            "name": "CPU hot",
            "metric": "cpu",
            "threshold": 90.0,
            "consecutive_samples": 1,
            "severity": "critical",
        },
    )
    beat = client.post(
        "/api/v1/agent/heartbeat",
        headers={"Authorization": f"Bearer {token}"},
        json={"metrics": {"cpu_percent": 95.0, "memory_percent": 10.0}},
    )
    assert beat.status_code == 200, beat.text
    alert_id = client.get("/api/v1/alerts").json()["items"][0]["id"]
    incident = client.post(
        "/api/v1/incidents",
        json={
            "lab_id": lab["id"],
            "title": "Overheating row",
            "description": "Before.",
            "severity": "critical",
            "alert_ids": [alert_id],
        },
    ).json()
    return {"lab": lab, "incident": incident}


def _audits(db: Session) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == "incident.updated")))


def test_operator_updates_title_and_severity(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    response = client.patch(
        f"/api/v1/incidents/{incident_id}",
        json={"title": "Updated title", "severity": "warning"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["title"] == "Updated title"
    assert body["severity"] == "warning"
    assert body["description"] == "Before."  # untouched
    assert body["alerts"] and body["alert_count"] == 1
    rows = _audits(db)
    assert len(rows) == 1
    assert rows[0].entity_id == incident_id
    assert set((rows[0].meta or {}).keys()) <= METADATA_KEYS
    assert sorted((rows[0].meta or {})["changed"]) == ["severity", "title"]


def test_noop_patch_writes_no_audit(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    response = client.patch(f"/api/v1/incidents/{incident_id}", json={})
    assert response.status_code == 200, response.text
    assert response.json()["title"] == "Overheating row"
    assert _audits(db) == []


def test_invalid_input_rejected(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    assert (
        client.patch(f"/api/v1/incidents/{incident_id}", json={"severity": "bogus"}).status_code
        == 422
    )
    assert client.patch(f"/api/v1/incidents/{incident_id}", json={"title": "  "}).status_code == 422
    assert _audits(db) == []


def test_viewer_cannot_patch(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    _login_member(client, db, "viewer-patch@college.example", ctx["lab"]["id"], Role.VIEWER)
    response = client.patch(f"/api/v1/incidents/{incident_id}", json={"title": "Nope"})
    assert response.status_code == 403, response.text
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_cross_lab_patch_masked_as_missing(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    # Non-member staff cannot see the lab's incident: masked 404.
    staff = "staff-out@college.example"
    make_user(db, email=staff, role=Role.STAFF)
    db.commit()
    login(client, staff, "password-1234-abcdef")
    response = client.patch(f"/api/v1/incidents/{ctx['incident']['id']}", json={"title": "Nope"})
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "INCIDENT_NOT_FOUND"


def test_unauthenticated_and_malformed_id(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    client.post("/api/v1/auth/logout")
    assert (
        client.patch(
            f"/api/v1/incidents/{ctx['incident']['id']}", json={"title": "Nope"}
        ).status_code
        == 401
    )
    _login_as(client, db, "admin-again@college.example", Role.ADMIN)
    assert client.patch("/api/v1/incidents/not-a-uuid", json={"title": "x"}).status_code == 422


def test_clearing_description_stores_null(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    assert ctx["incident"]["description"] == "Before."
    response = client.patch(f"/api/v1/incidents/{incident_id}", json={"description": "   "})
    assert response.status_code == 200, response.text
    assert response.json()["description"] is None
