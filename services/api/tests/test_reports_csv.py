"""Incident CSV export tests (M8.2): filters, escaping, RBAC, bounds."""

import csv
import io
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.models import AuditLog, LabMembership, Role
from tests.conftest import login, make_user


def _login_as(client: TestClient, db: Session, email: str, role: str) -> None:
    make_user(db, email=email, role=role)
    db.commit()
    login(client, email, "password-1234-abcdef")


def _setup(client: TestClient, db: Session) -> dict:
    _login_as(client, db, "admin-csv@college.example", Role.ADMIN)
    lab = client.post("/api/v1/labs", json={"name": "CSV Lab"}).json()
    device = client.post(
        "/api/v1/devices", json={"lab_id": lab["id"], "hostname": "csv-pc-01"}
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
    tricky_title = '=HYPERLINK("http://evil.example", "click"), quoted "x"\nnewline'
    incident = client.post(
        "/api/v1/incidents",
        json={
            "lab_id": lab["id"],
            "title": tricky_title,
            "description": 'Line one,\nline "two".',
            "severity": "critical",
            "alert_ids": [alert_id],
        },
    )
    assert incident.status_code == 201, incident.text
    return {"lab": lab, "device": device, "incident": incident.json()}


def _rows(client: TestClient, **params) -> list[list[str]]:
    response = client.get("/api/v1/reports/incidents.csv", params=params)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "incidents.csv" in response.headers["content-disposition"]
    return list(csv.reader(io.StringIO(response.text)))


def test_export_header_and_row_with_safe_escaping(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    rows = _rows(client)
    assert rows[0] == [
        "id",
        "lab_id",
        "lab_name",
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
    ]
    assert len(rows) == 2
    by_col = dict(zip(rows[0], rows[1]))
    assert by_col["id"] == ctx["incident"]["id"]
    assert by_col["lab_name"] == ctx["lab"]["name"]
    assert by_col["alert_count"] == "1"
    # Formula-leading title is single-quote guarded; commas/quotes/newlines
    # survive a csv round-trip instead of splitting columns.
    assert by_col["title"].startswith("'=HYPERLINK")
    assert 'quoted "x"' in by_col["title"] and "\n" in by_col["title"]
    assert by_col["description"] == 'Line one,\nline "two".'
    # Exports write no audit rows (reads never do).
    before = len(db.scalars(select(AuditLog)).all())
    _rows(client)
    assert len(db.scalars(select(AuditLog)).all()) == before


def test_export_filters_match_list_semantics(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    assert len(_rows(client, lab_id=ctx["lab"]["id"])) == 2
    assert len(_rows(client, state="open")) == 2
    assert len(_rows(client, state="resolved")) == 1  # header only
    assert len(_rows(client, severity="critical")) == 2
    assert len(_rows(client, device_id=ctx["device"]["id"])) == 2
    bad = client.get("/api/v1/reports/incidents.csv", params={"state": "bogus"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "INVALID_FILTER"


def test_export_rbac(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    viewer = "viewer-csv@college.example"
    user = make_user(db, email=viewer, role=Role.VIEWER)
    db.add(LabMembership(user_id=user.id, lab_id=uuid.UUID(ctx["lab"]["id"]), role=Role.VIEWER))
    db.commit()
    login(client, viewer, "password-1234-abcdef")
    assert len(_rows(client)) == 2  # viewers may export what they see
    outsider = "outsider-csv@college.example"
    make_user(db, email=outsider, role=Role.STAFF)
    db.commit()
    login(client, outsider, "password-1234-abcdef")
    assert len(_rows(client)) == 1  # sees nothing, header only, never an error
    masked = client.get("/api/v1/reports/incidents.csv", params={"lab_id": ctx["lab"]["id"]})
    assert masked.status_code == 404
    assert masked.json()["error"]["code"] == "LAB_NOT_FOUND"
    client.post("/api/v1/auth/logout")
    assert client.get("/api/v1/reports/incidents.csv").status_code == 401


def test_formula_guard_covers_padded_and_pipe_leaders(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    incident_id = ctx["incident"]["id"]
    # (stored title, predicate on the exported cell)
    cases = [
        ("\t=cmd|'/c calc'!A0", lambda cell: cell.startswith("'")),
        ("  +cmd|'/c calc'!A0", lambda cell: cell.startswith("'")),
        (" @SUM(1+1)", lambda cell: cell.startswith("'")),
        ("|calc|' /c calc", lambda cell: cell.startswith("'")),
        ("%0d-2+3+cmd", lambda cell: cell.startswith("'")),
        ("Total\n=cmd|'/c calc'!A0", lambda cell: cell.startswith("'")),
    ]
    for title, holds in cases:
        response = client.patch(f"/api/v1/incidents/{incident_id}", json={"title": title})
        assert response.status_code == 200, (title, response.text)
        rows = _rows(client)
        assert len(rows) == 2
        cell = dict(zip(rows[0], rows[1]))["title"]
        assert holds(cell), (title, cell)
