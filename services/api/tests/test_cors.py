"""CORS regression tests (post-M6 QA).

The browser dashboard calls the API cross-origin in the documented local
setup (Next.js on :3000, API on :8000), so preflight and credentialed
responses must allow the configured frontend origins — and no others.
"""

from fastapi.testclient import TestClient


def test_preflight_allows_configured_origin(client: TestClient) -> None:
    response = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert response.headers["access-control-allow-credentials"] == "true"


def test_preflight_rejects_unknown_origin(client: TestClient) -> None:
    response = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert "access-control-allow-origin" not in response.headers


def test_actual_response_carries_allowed_origin(client: TestClient) -> None:
    response = client.get("/api/v1/health", headers={"Origin": "http://127.0.0.1:3000"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:3000"


def test_preflight_allows_member_delete(client: TestClient) -> None:
    """The admin UI removes lab members with DELETE; CORS must preflight it."""
    response = client.options(
        "/api/v1/labs/00000000-0000-0000-0000-000000000000/members/00000000-0000-0000-0000-000000000000",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "DELETE",
        },
    )
    assert response.status_code == 200
    assert "DELETE" in response.headers["access-control-allow-methods"]
