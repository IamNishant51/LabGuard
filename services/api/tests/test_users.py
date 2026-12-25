"""M9 staff-account administration: creation, roles, resets, self-lockout guard."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.models import AuditLog, Role, User, UserSession
from tests.conftest import login, make_user

ADMIN_PW = "password-1234-abcdef"


def _admin(client: TestClient, db: Session) -> User:
    admin = make_user(db, email="admin@college.example", role=Role.ADMIN)
    login(client, admin.email, ADMIN_PW)
    return admin


def _create(client: TestClient, email: str = "staff@college.example") -> dict:
    response = client.post(
        "/api/v1/users",
        json={
            "email": email,
            "password": "staff-password-123",
            "display_name": "Lab Staff",
            "role": Role.STAFF,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_admin_creates_user_who_can_log_in(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client, "  Staff@College.Example ")
    assert created["email"] == "staff@college.example"
    assert created["role"] == Role.STAFF
    assert created["is_active"] is True
    assert "password" not in created

    other = TestClient(client.app)
    login(other, "staff@college.example", "staff-password-123")
    assert other.get("/api/v1/auth/me").json()["email"] == "staff@college.example"


def test_create_user_writes_secret_free_audit(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client)
    rows = list(db.scalars(select(AuditLog).where(AuditLog.action == "user.created")))
    assert len(rows) == 1
    assert rows[0].entity_id == created["id"]
    assert rows[0].meta is not None
    assert rows[0].meta["email"] == "staff@college.example"
    assert "password" not in rows[0].meta


def test_duplicate_email_conflicts_case_insensitively(client: TestClient, db: Session) -> None:
    _admin(client, db)
    _create(client, "dup@college.example")
    response = client.post(
        "/api/v1/users",
        json={
            "email": "DUP@college.example",
            "password": "staff-password-123",
            "display_name": "Second",
            "role": Role.VIEWER,
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "USER_EXISTS"


def test_invalid_role_and_short_password_are_422(client: TestClient, db: Session) -> None:
    _admin(client, db)
    bad_role = client.post(
        "/api/v1/users",
        json={
            "email": "x@college.example",
            "password": "staff-password-123",
            "display_name": "X",
            "role": "superuser",
        },
    )
    assert bad_role.status_code == 422
    short = client.post(
        "/api/v1/users",
        json={
            "email": "y@college.example",
            "password": "short",
            "display_name": "Y",
            "role": Role.VIEWER,
        },
    )
    assert short.status_code == 422


def test_non_admin_and_anonymous_are_denied(client: TestClient, db: Session) -> None:
    staff = make_user(db, email="staff@college.example", role=Role.STAFF)
    login(client, staff.email, ADMIN_PW)
    assert client.get("/api/v1/users").status_code == 403
    assert (
        client.post(
            "/api/v1/users",
            json={
                "email": "n@college.example",
                "password": "staff-password-123",
                "display_name": "N",
                "role": Role.VIEWER,
            },
        ).status_code
        == 403
    )
    anonymous = TestClient(client.app)
    assert anonymous.get("/api/v1/users").status_code == 401
    assert (
        anonymous.patch("/api/v1/users/00000000-0000-0000-0000-000000000000", json={}).status_code
        == 401
    )


def test_list_users_paginates_and_filters(client: TestClient, db: Session) -> None:
    _admin(client, db)
    for index in range(3):
        _create(client, f"staff{index}@college.example")
    page = client.get("/api/v1/users", params={"page_size": 2}).json()
    assert page["total"] == 4 and page["page_size"] == 2 and len(page["items"]) == 2
    found = client.get("/api/v1/users", params={"q": "staff1"}).json()
    assert found["total"] == 1 and found["items"][0]["email"] == "staff1@college.example"


def test_user_search_treats_like_wildcards_as_literals(client: TestClient, db: Session) -> None:
    _admin(client, db)
    _create(client, "staff1@college.example")
    assert client.get("/api/v1/users", params={"q": "%"}).json()["total"] == 0
    assert client.get("/api/v1/users", params={"q": "_"}).json()["total"] == 0


def test_patch_updates_fields_and_audits_only_changes(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client)
    url = f"/api/v1/users/{created['id']}"
    updated = client.patch(url, json={"display_name": "Renamed", "role": Role.VIEWER})
    assert updated.status_code == 200, updated.text
    assert updated.json()["display_name"] == "Renamed"
    assert updated.json()["role"] == Role.VIEWER
    rows = list(db.scalars(select(AuditLog).where(AuditLog.action == "user.updated")))
    assert len(rows) == 1 and rows[0].meta is not None
    assert set(rows[0].meta["changed"]) == {"display_name", "role"}

    # No-op patch writes no second row.
    assert client.patch(url, json={"display_name": "Renamed"}).status_code == 200
    assert len(list(db.scalars(select(AuditLog).where(AuditLog.action == "user.updated")))) == 1


def test_password_reset_revokes_existing_sessions(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client)
    other = TestClient(client.app)
    login(other, "staff@college.example", "staff-password-123")
    assert other.get("/api/v1/auth/me").status_code == 200

    response = client.patch(
        f"/api/v1/users/{created['id']}", json={"password": "brand-new-password-9"}
    )
    assert response.status_code == 200, response.text
    assert other.get("/api/v1/auth/me").status_code == 401
    rows = list(
        db.scalars(select(UserSession).where(UserSession.user_id == uuid.UUID(created["id"])))
    )
    assert all(row.revoked_at is not None for row in rows)

    fresh = TestClient(client.app)
    login(fresh, "staff@college.example", "brand-new-password-9")


def test_null_password_patch_is_a_noop(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client)
    other = TestClient(client.app)
    login(other, "staff@college.example", "staff-password-123")
    before_hash = db.get(User, uuid.UUID(created["id"])).password_hash

    response = client.patch(f"/api/v1/users/{created['id']}", json={"password": None})

    assert response.status_code == 200, response.text
    assert db.get(User, uuid.UUID(created["id"])).password_hash == before_hash
    session = db.scalars(
        select(UserSession).where(UserSession.user_id == uuid.UUID(created["id"]))
    ).one()
    assert session.revoked_at is None
    assert other.get("/api/v1/auth/me").status_code == 200
    assert db.scalars(select(AuditLog).where(AuditLog.action == "user.updated")).all() == []


def test_deactivated_user_cannot_log_in(client: TestClient, db: Session) -> None:
    _admin(client, db)
    created = _create(client)
    assert (
        client.patch(f"/api/v1/users/{created['id']}", json={"is_active": False}).status_code == 200
    )
    blocked = TestClient(client.app)
    response = blocked.post(
        "/api/v1/auth/login",
        json={"email": "staff@college.example", "password": "staff-password-123"},
    )
    assert response.status_code == 401


def test_admin_cannot_lock_themselves_out(client: TestClient, db: Session) -> None:
    admin = _admin(client, db)
    url = f"/api/v1/users/{admin.id}"
    deactivate = client.patch(url, json={"is_active": False})
    assert deactivate.status_code == 409
    assert deactivate.json()["error"]["code"] == "SELF_LOCKOUT"
    demote = client.patch(url, json={"role": Role.VIEWER})
    assert demote.status_code == 409


def test_unknown_user_is_404(client: TestClient, db: Session) -> None:
    _admin(client, db)
    response = client.patch(
        "/api/v1/users/00000000-0000-0000-0000-000000000000", json={"display_name": "X"}
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "USER_NOT_FOUND"
