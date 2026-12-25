"""Incident management tests (M7.4): creation, reads, lifecycle, attachment."""

import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from labguard_api.audit import METADATA_KEYS
from labguard_api.models import AuditLog, LabMembership, Role
from tests.conftest import login, make_user

INCIDENT_KEYS = {
    "id",
    "lab_id",
    "title",
    "description",
    "severity",
    "state",
    "alert_count",
    "acknowledged_at",
    "acknowledged_by",
    "resolved_at",
    "resolved_by",
    "resolution_notes",
    "created_at",
    "updated_at",
}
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
    db.commit()
    login(client, email, "password-1234-abcdef")


def _login_member(client: TestClient, db: Session, email: str, lab_id: str, lab_role: str) -> None:
    user = make_user(db, email=email, role=Role.VIEWER)
    db.add(LabMembership(user_id=user.id, lab_id=uuid.UUID(lab_id), role=lab_role))
    db.commit()
    login(client, email, "password-1234-abcdef")


def _lab(client: TestClient, name: str = "Physics Lab") -> dict:
    response = client.post("/api/v1/labs", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def _device(client: TestClient, lab_id: str, hostname: str) -> dict:
    response = client.post("/api/v1/devices", json={"lab_id": lab_id, "hostname": hostname})
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client: TestClient, device_id: str) -> str:
    response = client.post(f"/api/v1/devices/{device_id}/enrollment-token")
    assert response.status_code == 201, response.text
    return response.json()["token"]


def _rule(client: TestClient, lab_id: str) -> dict:
    response = client.post(
        "/api/v1/alert-rules",
        json={
            "lab_id": lab_id,
            "name": "CPU hot",
            "metric": "cpu",
            "threshold": 90.0,
            "consecutive_samples": 1,
            "severity": "critical",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _beat(client: TestClient, token: str, cpu: float) -> None:
    response = client.post(
        "/api/v1/agent/heartbeat",
        headers={"Authorization": f"Bearer {token}"},
        json={"metrics": {"cpu_percent": cpu, "memory_percent": 10.0}},
    )
    assert response.status_code == 200, response.text


def _setup_lab(
    client: TestClient, db: Session, slug: str = "physics", name: str = "Physics Lab"
) -> dict:
    """Admin-owned lab with a firing rule and two devices holding open alerts."""
    _login_as(client, db, f"admin-{slug}@college.example", Role.ADMIN)
    lab = _lab(client, name)
    tokens = []
    for hostname in ("lab-pc-01", "lab-pc-02"):
        device = _device(client, lab["id"], hostname)
        tokens.append(_issue(client, device["id"]))
    _rule(client, lab["id"])
    for token in tokens:
        _beat(client, token, 95.0)
    return lab


def _alert_ids(client: TestClient, **params) -> list[str]:
    response = client.get("/api/v1/alerts", params=params)
    assert response.status_code == 200, response.text
    return [a["id"] for a in response.json()["items"]]


def _create(client: TestClient, lab_id: str, alert_ids: list[str], **overrides):
    body = {
        "lab_id": lab_id,
        "title": "Overheating row",
        "description": "Two PCs breaching CPU.",
        "severity": "critical",
        "alert_ids": alert_ids,
    }
    body.update(overrides)
    return client.post("/api/v1/incidents", json=body)


def _audits(db: Session, action: str) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == action)))


# --- creation ---


def test_create_incident_query_count_is_bounded(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db, slug="query", name="Query Lab")
    alert_ids = _alert_ids(client, lab_id=lab["id"])

    statements: list[str] = []
    bind = db.get_bind()

    def collect_sql(*args) -> None:
        statements.append(args[2])

    event.listen(bind, "before_cursor_execute", collect_sql)
    try:
        response = client.post(
            "/api/v1/incidents",
            json={
                "lab_id": lab["id"],
                "title": "Bounded incident",
                "severity": "critical",
                "alert_ids": alert_ids,
            },
        )
    finally:
        event.remove(bind, "before_cursor_execute", collect_sql)
    assert response.status_code == 201, response.text
    assert response.json()["alert_count"] == len(alert_ids)
    assert len(statements) <= 25


def test_create_from_one_alert(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    response = _create(client, lab["id"], [alert_id])
    assert response.status_code == 201, response.text
    incident = response.json()
    assert incident["state"] == "open"
    assert incident["lab_id"] == lab["id"]
    assert incident["title"] == "Overheating row"
    assert incident["severity"] == "critical"
    assert incident["alert_count"] == 1
    assert [a["id"] for a in incident["alerts"]] == [alert_id]
    assert set(incident["alerts"][0]) == ALERT_KEYS
    created = _audits(db, "incident.created")
    assert len(created) == 1 and created[0].entity_id == incident["id"]
    attached = _audits(db, "incident.alert_attached")
    assert len(attached) == 1
    assert attached[0].meta and attached[0].meta["alert_id"] == alert_id


def test_create_from_multiple_alerts(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    assert len(alert_ids) == 2
    response = _create(client, lab["id"], alert_ids)
    assert response.status_code == 201, response.text
    incident = response.json()
    assert incident["alert_count"] == 2
    assert sorted(a["id"] for a in incident["alerts"]) == sorted(alert_ids)
    assert len(_audits(db, "incident.alert_attached")) == 2


def test_create_cross_lab_alert_masked(client: TestClient, db: Session) -> None:
    lab_a = _setup_lab(client, db, "lab-a", "Lab A")
    lab_b = _setup_lab(client, db, "lab-b", "Lab B")
    foreign = _alert_ids(client, lab_id=lab_b["id"])[0]
    response = _create(client, lab_a["id"], [foreign])
    assert response.status_code == 404, response.text
    assert response.json()["error"]["code"] == "ALERT_NOT_FOUND"


def test_create_nonexistent_alert_rolls_back(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    good = _alert_ids(client)[0]
    response = _create(client, lab["id"], [good, str(uuid.uuid4())])
    assert response.status_code == 404, response.text
    assert client.get("/api/v1/incidents").json()["total"] == 0
    assert _audits(db, "incident.created") == []
    assert _audits(db, "incident.alert_attached") == []


def test_create_duplicate_ids_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    response = _create(client, lab["id"], [alert_id, alert_id])
    assert response.status_code == 409, response.text
    assert response.json()["error"]["code"] == "ALERT_ALREADY_ATTACHED"
    assert client.get("/api/v1/incidents").json()["total"] == 0


def test_create_already_attached_alert_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    assert _create(client, lab["id"], [alert_ids[0]]).status_code == 201
    response = _create(client, lab["id"], alert_ids)
    assert response.status_code == 409, response.text
    assert response.json()["error"]["code"] == "ALERT_ALREADY_ATTACHED"
    assert client.get("/api/v1/incidents").json()["total"] == 1


def test_create_empty_alert_ids_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    response = _create(client, lab["id"], [])
    assert response.status_code == 422, response.text


def test_viewer_cannot_create(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    _login_member(client, db, "viewer@college.example", lab["id"], Role.VIEWER)
    response = _create(client, lab["id"], [alert_id])
    assert response.status_code == 403, response.text


def test_operator_can_create(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    _login_member(client, db, "staff@college.example", lab["id"], Role.STAFF)
    response = _create(client, lab["id"], [alert_id])
    assert response.status_code == 201, response.text


def test_global_admin_can_create_without_membership(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    _login_as(client, db, "root@college.example", Role.ADMIN)
    response = _create(client, lab["id"], [alert_id])
    assert response.status_code == 201, response.text


def test_unauthenticated_create_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_id = _alert_ids(client)[0]
    assert client.post("/api/v1/auth/logout").status_code == 204
    response = client.post(
        "/api/v1/incidents",
        json={"lab_id": lab["id"], "title": "x", "alert_ids": [alert_id]},
    )
    assert response.status_code == 401, response.text


# --- reads ---


def test_list_and_detail_shapes(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    incident_id = _create(client, lab["id"], [alert_ids[0]]).json()["id"]
    page = client.get("/api/v1/incidents").json()
    assert page["total"] == 1
    assert set(page["items"][0]) == INCIDENT_KEYS
    assert page["items"][0]["alert_count"] == 1
    detail = client.get(f"/api/v1/incidents/{incident_id}").json()
    assert set(detail) == (INCIDENT_KEYS | {"alerts"})
    assert [a["id"] for a in detail["alerts"]] == [alert_ids[0]]


def test_list_filters_and_pagination(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    first = _create(client, lab["id"], [alert_ids[0]], severity="info").json()
    second = _create(client, lab["id"], [alert_ids[1]]).json()
    assert client.get("/api/v1/incidents", params={"lab_id": lab["id"]}).json()["total"] == 2
    by_state = client.get("/api/v1/incidents", params={"state": "open"}).json()
    assert by_state["total"] == 2
    by_severity = client.get("/api/v1/incidents", params={"severity": "info"}).json()
    assert by_severity["total"] == 1 and by_severity["items"][0]["id"] == first["id"]
    device_id = second["alerts"][0]["device_id"]
    by_device = client.get("/api/v1/incidents", params={"device_id": device_id}).json()
    assert by_device["total"] == 1 and by_device["items"][0]["id"] == second["id"]
    paged = client.get("/api/v1/incidents", params={"page": 2, "page_size": 1}).json()
    assert (paged["total"], paged["page"], len(paged["items"])) == (2, 2, 1)
    bad = client.get("/api/v1/incidents", params={"state": "bogus"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "INVALID_FILTER"


def test_cross_lab_masking_and_viewer_reads(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    other = _setup_lab(client, db, "other", "Other Lab")
    incident_id = _create(client, lab["id"], [_alert_ids(client, lab_id=lab["id"])[0]]).json()["id"]
    _login_member(client, db, "outsider@college.example", other["id"], Role.STAFF)
    missing = client.get(f"/api/v1/incidents/{incident_id}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "INCIDENT_NOT_FOUND"
    assert client.get("/api/v1/incidents").json()["total"] == 0
    filtered = client.get("/api/v1/incidents", params={"lab_id": lab["id"]})
    assert filtered.status_code == 404
    _login_member(client, db, "viewer@college.example", lab["id"], Role.VIEWER)
    assert client.get(f"/api/v1/incidents/{incident_id}").status_code == 200
    assert client.get("/api/v1/incidents").json()["total"] == 1


def test_get_creates_no_audit(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    incident_id = _create(client, lab["id"], [_alert_ids(client)[0]]).json()["id"]
    before = len(db.scalars(select(AuditLog)).all())
    client.get("/api/v1/incidents")
    client.get(f"/api/v1/incidents/{incident_id}")
    assert len(db.scalars(select(AuditLog)).all()) == before


# --- lifecycle ---


def test_acknowledge_then_resolve(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    incident_id = _create(client, lab["id"], [_alert_ids(client)[0]]).json()["id"]
    ack = client.post(f"/api/v1/incidents/{incident_id}/acknowledge")
    assert ack.status_code == 200, ack.text
    assert ack.json()["state"] == "acknowledged"
    assert ack.json()["acknowledged_by"] is not None
    assert ack.json()["acknowledged_at"] is not None
    assert len(_audits(db, "incident.acknowledged")) == 1
    repeat_ack = client.post(f"/api/v1/incidents/{incident_id}/acknowledge")
    assert repeat_ack.status_code == 409
    assert repeat_ack.json()["error"]["code"] == "INVALID_STATE_TRANSITION"
    resolve = client.post(
        f"/api/v1/incidents/{incident_id}/resolve",
        json={"resolution_notes": "Replaced thermal paste."},
    )
    assert resolve.status_code == 200, resolve.text
    body = resolve.json()
    assert body["state"] == "resolved"
    assert body["resolved_by"] is not None and body["resolved_at"] is not None
    assert body["resolution_notes"] == "Replaced thermal paste."
    assert len(_audits(db, "incident.resolved")) == 1
    assert client.post(f"/api/v1/incidents/{incident_id}/resolve").status_code == 409
    assert client.post(f"/api/v1/incidents/{incident_id}/acknowledge").status_code == 409


def test_direct_resolve_from_open(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    incident_id = _create(client, lab["id"], [_alert_ids(client)[0]]).json()["id"]
    response = client.post(f"/api/v1/incidents/{incident_id}/resolve")
    assert response.status_code == 200, response.text
    assert response.json()["state"] == "resolved"
    assert response.json()["resolution_notes"] is None


def test_lifecycle_rbac(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    incident_id = _create(client, lab["id"], [_alert_ids(client)[0]]).json()["id"]
    _login_member(client, db, "viewer@college.example", lab["id"], Role.VIEWER)
    assert client.post(f"/api/v1/incidents/{incident_id}/acknowledge").status_code == 403
    assert client.post(f"/api/v1/incidents/{incident_id}/resolve").status_code == 403
    other = _setup_lab(client, db, "other", "Other Lab")
    _login_member(client, db, "stranger@college.example", other["id"], Role.STAFF)
    missing = client.post(f"/api/v1/incidents/{incident_id}/acknowledge")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "INCIDENT_NOT_FOUND"


# --- attachment ---


def test_attach_alert(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    incident_id = _create(client, lab["id"], [alert_ids[0]]).json()["id"]
    response = client.post(
        f"/api/v1/incidents/{incident_id}/alerts", json={"alert_id": alert_ids[1]}
    )
    assert response.status_code == 200, response.text
    assert response.json()["alert_count"] == 2
    assert len(_audits(db, "incident.alert_attached")) == 2


def test_attach_duplicate_and_elsewhere_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    first = _create(client, lab["id"], [alert_ids[0]]).json()["id"]
    dupe = client.post(f"/api/v1/incidents/{first}/alerts", json={"alert_id": alert_ids[0]})
    assert dupe.status_code == 409
    assert dupe.json()["error"]["code"] == "ALERT_ALREADY_ATTACHED"
    second = _create(client, lab["id"], [alert_ids[1]]).json()["id"]
    clash = client.post(f"/api/v1/incidents/{second}/alerts", json={"alert_id": alert_ids[0]})
    assert clash.status_code == 409
    assert clash.json()["error"]["code"] == "ALERT_ALREADY_ATTACHED"
    assert client.get(f"/api/v1/incidents/{first}").json()["alert_count"] == 1


def test_attach_cross_lab_masked(client: TestClient, db: Session) -> None:
    lab_a = _setup_lab(client, db, "lab-a", "Lab A")
    lab_b = _setup_lab(client, db, "lab-b", "Lab B")
    incident_id = _create(client, lab_a["id"], _alert_ids(client, lab_id=lab_a["id"])[:1]).json()[
        "id"
    ]
    foreign = _alert_ids(client, lab_id=lab_b["id"])[0]
    response = client.post(f"/api/v1/incidents/{incident_id}/alerts", json={"alert_id": foreign})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "ALERT_NOT_FOUND"


def test_attach_to_resolved_incident_rejected(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    incident_id = _create(client, lab["id"], [alert_ids[0]]).json()["id"]
    assert client.post(f"/api/v1/incidents/{incident_id}/resolve").status_code == 200
    response = client.post(
        f"/api/v1/incidents/{incident_id}/alerts", json={"alert_id": alert_ids[1]}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE_TRANSITION"


def test_resolved_alert_stays_linked(client: TestClient, db: Session) -> None:
    _login_as(client, db, "admin@college.example", Role.ADMIN)
    lab = _lab(client)
    device = _device(client, lab["id"], "lab-pc-01")
    token = _issue(client, device["id"])
    _rule(client, lab["id"])
    _beat(client, token, 95.0)
    alert_id = _alert_ids(client)[0]
    incident_id = _create(client, lab["id"], [alert_id]).json()["id"]
    _beat(client, token, 40.0)  # alert auto-resolves; history must remain
    detail = client.get(f"/api/v1/incidents/{incident_id}").json()
    assert detail["alert_count"] == 1
    assert detail["alerts"][0]["state"] == "resolved"


def test_attach_viewer_forbidden(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    incident_id = _create(client, lab["id"], [alert_ids[0]]).json()["id"]
    _login_member(client, db, "viewer@college.example", lab["id"], Role.VIEWER)
    response = client.post(
        f"/api/v1/incidents/{incident_id}/alerts", json={"alert_id": alert_ids[1]}
    )
    assert response.status_code == 403, response.text


# --- audit + secrecy ---


def test_incident_audit_metadata_secret_free(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    alert_ids = _alert_ids(client)
    incident_id = _create(client, lab["id"], alert_ids).json()["id"]
    client.post(f"/api/v1/incidents/{incident_id}/acknowledge")
    client.post(f"/api/v1/incidents/{incident_id}/resolve", json={"resolution_notes": "ok"})
    rows = db.scalars(select(AuditLog)).all()
    actions = {row.action for row in rows}
    assert {
        "incident.created",
        "incident.alert_attached",
        "incident.acknowledged",
        "incident.resolved",
    } <= actions
    # Keys stay inside the audit allow-list (credential_id there is a
    # non-secret UUID by design); values must carry no secret material.
    for row in rows:
        assert set((row.meta or {})) <= METADATA_KEYS
    blob = json.dumps([row.meta for row in rows], default=str).lower()
    for secret in ("password", "token_hash", "secret"):
        assert secret not in blob


def test_incident_bodies_expose_no_secrets(client: TestClient, db: Session) -> None:
    lab = _setup_lab(client, db)
    incident = _create(client, lab["id"], [_alert_ids(client)[0]]).json()
    blob = json.dumps(incident).lower()
    for secret in ("password_hash", "token_hash", "session", "credential", "secret"):
        assert secret not in blob
