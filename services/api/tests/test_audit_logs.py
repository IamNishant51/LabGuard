"""M9 audit-log read endpoint: admin-only, newest first, filtered."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from labguard_api.models import Role
from tests.conftest import login, make_user

ADMIN_PW = "password-1234-abcdef"


def _admin(client: TestClient, db: Session) -> None:
    admin = make_user(db, email="admin@college.example", role=Role.ADMIN)
    login(client, admin.email, ADMIN_PW)


def _create_user(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/users",
        json={
            "email": email,
            "password": "staff-password-123",
            "display_name": "Staff",
            "role": Role.STAFF,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_audit_log_requires_global_admin(client: TestClient, db: Session) -> None:
    anonymous = TestClient(client.app)
    assert anonymous.get("/api/v1/audit-logs").status_code == 401
    staff = make_user(db, email="staff@college.example", role=Role.STAFF)
    login(client, staff.email, ADMIN_PW)
    assert client.get("/api/v1/audit-logs").status_code == 403


def test_audit_log_lists_newest_first_with_actor(client: TestClient, db: Session) -> None:
    _admin(client, db)
    _create_user(client, "one@college.example")
    _create_user(client, "two@college.example")
    page = client.get("/api/v1/audit-logs").json()
    assert page["total"] == 2
    assert [item["metadata"]["email"] for item in page["items"]] == [
        "two@college.example",
        "one@college.example",
    ]
    assert all(item["actor_email"] == "admin@college.example" for item in page["items"])
    assert all(item["action"] == "user.created" for item in page["items"])


def test_audit_log_filters_and_paginates(client: TestClient, db: Session) -> None:
    _admin(client, db)
    first = _create_user(client, "one@college.example")
    _create_user(client, "two@college.example")

    by_action = client.get("/api/v1/audit-logs", params={"action": "user.created"}).json()
    assert by_action["total"] == 2
    by_entity = client.get(
        "/api/v1/audit-logs", params={"entity_type": "user", "entity_id": first["id"]}
    ).json()
    assert by_entity["total"] == 1
    assert by_entity["items"][0]["entity_id"] == first["id"]

    paged = client.get("/api/v1/audit-logs", params={"page_size": 1, "page": 2}).json()
    assert paged["total"] == 2 and len(paged["items"]) == 1
    assert paged["items"][0]["metadata"]["email"] == "one@college.example"

    assert client.get("/api/v1/audit-logs", params={"action": "no.such"}).json()["total"] == 0
