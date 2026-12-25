"""M1 health-endpoint tests: normal response shape and no-secret leakage."""

from fastapi.testclient import TestClient

from labguard_api.main import app, create_app

client = TestClient(app)


def test_health_returns_200_with_status_and_server_time() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "server_time" in body
    assert "T" in body["server_time"]  # ISO-8601 UTC timestamp


def test_health_exposes_no_secrets() -> None:
    body = client.get("/api/v1/health").json()
    blob = str(body).lower()
    for forbidden in ("password", "secret", "token", "postgres", "database_url"):
        assert forbidden not in blob


def test_unknown_route_is_404() -> None:
    assert client.get("/api/v1/does-not-exist").status_code == 404


def test_api_security_headers_and_body_limit() -> None:
    response = client.get("/api/v1/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert response.headers["cache-control"] == "no-store"

    oversized = client.post(
        "/api/v1/auth/login",
        content=b'{"email":"' + b"x" * (256 * 1024) + b'","password":"x"}',
        headers={"Content-Type": "application/json"},
    )
    assert oversized.status_code == 413


def test_production_disables_interactive_docs(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    production_client = TestClient(create_app())
    assert production_client.get("/docs").status_code == 404
    assert production_client.get("/redoc").status_code == 404
    assert production_client.get("/openapi.json").status_code == 404
