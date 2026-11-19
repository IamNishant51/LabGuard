"""Lab update tests (M9): PATCH /labs/{id} rename / relocate / clear."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.audit import METADATA_KEYS
from labguard_api.models import AuditLog, Role
from tests.conftest import login, make_user


def _admin(client: TestClient, db: Session, email: str = "admin@college.example") -> None:
    make_user(db, email=email, role=Role.ADMIN)
    db.commit()
    login(client, email, "password-1234-abcdef")


def _lab(client: TestClient, name: str = "Physics Lab") -> dict:
    response = client.post("/api/v1/labs", json={"name": name, "location": "Block A"})
    assert response.status_code == 201, response.text
    return response.json()


def _audits(db: Session) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == "lab.updated")))


def test_rename_and_relocate(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    response = client.patch(
        f"/api/v1/labs/{lab['id']}", json={"name": "Chemistry Lab", "location": "Block B"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["name"] == "Chemistry Lab"
    assert response.json()["location"] == "Block B"
    rows = _audits(db)
    assert len(rows) == 1
    assert set((rows[0].meta or {}).keys()) <= METADATA_KEYS
    assert sorted((rows[0].meta or {})["changed"]) == ["location", "name"]


def test_clear_location_and_noop(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    cleared = client.patch(f"/api/v1/labs/{lab['id']}", json={"location": None})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["location"] is None
    assert len(_audits(db)) == 1
    noop = client.patch(f"/api/v1/labs/{lab['id']}", json={})
    assert noop.status_code == 200, noop.text
    assert len(_audits(db)) == 1  # no-op writes no audit row


def test_duplicate_name_and_invalid(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client, "Physics Lab")
    _lab(client, "Chemistry Lab")
    dup = client.patch(f"/api/v1/labs/{lab['id']}", json={"name": "Chemistry Lab"})
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "LAB_EXISTS"
    assert client.patch(f"/api/v1/labs/{lab['id']}", json={"name": "  "}).status_code == 422
    assert _audits(db) == []


def test_non_admin_cannot_patch(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    make_user(db, email="staff@college.example", role=Role.STAFF)
    db.commit()
    login(client, "staff@college.example", "password-1234-abcdef")
    response = client.patch(f"/api/v1/labs/{lab['id']}", json={"name": "Nope"})
    assert response.status_code == 403, response.text
    client.post("/api/v1/auth/logout")
    assert client.patch(f"/api/v1/labs/{lab['id']}", json={"name": "Nope"}).status_code == 401
    _admin(client, db, "admin2@college.example")
    assert client.patch("/api/v1/labs/not-a-uuid", json={"name": "x"}).status_code == 422
    assert client.patch(f"/api/v1/labs/{uuid.uuid4()}", json={"name": "x"}).status_code == 404
