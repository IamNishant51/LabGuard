"""Dashboard summary tests (M8.3): presence buckets, state counts, scoping."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from labguard_api.models import AuditLog, Device, LabMembership, Role
from tests.conftest import login, make_user


def _login_as(client: TestClient, db: Session, email: str, role: str) -> None:
    make_user(db, email=email, role=role)
    db.commit()
    login(client, email, "password-1234-abcdef")


def _setup(client: TestClient, db: Session) -> dict:
    _login_as(client, db, "admin-sum@college.example", Role.ADMIN)
    lab = client.post("/api/v1/labs", json={"name": "Summary Lab"}).json()
    other = client.post("/api/v1/labs", json={"name": "Other Lab"}).json()
    now = datetime.now(timezone.utc)
    stamps = {
        "sum-online": now,
        "sum-stale": now - timedelta(seconds=300),
        "sum-offline": now - timedelta(seconds=1000),
        "sum-silent": None,
    }
    for hostname in stamps:
        device = client.post(
            "/api/v1/devices", json={"lab_id": lab["id"], "hostname": hostname}
        ).json()
        if stamps[hostname] is not None:
            naive = stamps[hostname].replace(tzinfo=None)  # SQLite stores naive
            db.query(Device).where(Device.id == uuid.UUID(device["id"])).update(
                {"last_seen_at": naive}
            )
    other_device = client.post(
        "/api/v1/devices", json={"lab_id": other["id"], "hostname": "other-pc"}
    ).json()
    db.commit()
    # One open + one acknowledged alert/incident in the main lab.
    token = client.post(f"/api/v1/devices/{other_device['id']}/enrollment-token").json()["token"]
    main_device = client.get("/api/v1/devices", params={"lab_id": lab["id"]}).json()["items"][0]
    main_token = client.post(f"/api/v1/devices/{main_device['id']}/enrollment-token").json()[
        "token"
    ]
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
    for bearer in (main_token, token):
        beat = client.post(
            "/api/v1/agent/heartbeat",
            headers={"Authorization": f"Bearer {bearer}"},
            json={"metrics": {"cpu_percent": 95.0, "memory_percent": 10.0}},
        )
        assert beat.status_code == 200, beat.text
    # Heartbeats refreshed last_seen_at on two devices; restore the plan.
    for hostname, stamp in stamps.items():
        row = db.scalar(select(Device).where(Device.hostname == hostname))
        assert row is not None
        row.last_seen_at = stamp.replace(tzinfo=None) if stamp else None
    db.commit()
    alert_ids = [a["id"] for a in client.get("/api/v1/alerts").json()["items"]]
    main_alerts = [
        a["id"] for a in client.get("/api/v1/alerts", params={"lab_id": lab["id"]}).json()["items"]
    ]
    assert len(main_alerts) >= 1
    incident = client.post(
        "/api/v1/incidents",
        json={
            "lab_id": lab["id"],
            "title": "Heat",
            "severity": "critical",
            "alert_ids": main_alerts[:1],
        },
    )
    assert incident.status_code == 201, incident.text
    client.post(f"/api/v1/alerts/{main_alerts[0]}/acknowledge")
    return {"lab": lab, "other": other, "alert_ids": alert_ids}


def test_summary_counts(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    body = client.get("/api/v1/dashboard/summary").json()
    assert body["lab_id"] is None
    assert body["devices"] == {
        "total": 5,
        "never_seen": 1,
        "online": 2,
        "stale": 1,
        "offline": 1,
    }
    assert body["alerts"] == {"open": 0, "acknowledged": 1, "resolved": 0}
    assert body["incidents"] == {"open": 1, "acknowledged": 0, "resolved": 0}
    scoped = client.get("/api/v1/dashboard/summary", params={"lab_id": ctx["lab"]["id"]}).json()
    assert scoped["lab_id"] == ctx["lab"]["id"]
    assert scoped["devices"]["total"] == 4
    assert scoped["alerts"] == {"open": 0, "acknowledged": 1, "resolved": 0}


def test_summary_scoping_and_auth(client: TestClient, db: Session) -> None:
    ctx = _setup(client, db)
    viewer = "viewer-sum@college.example"
    user = make_user(db, email=viewer, role=Role.VIEWER)
    db.add(LabMembership(user_id=user.id, lab_id=uuid.UUID(ctx["lab"]["id"]), role=Role.VIEWER))
    db.commit()
    login(client, viewer, "password-1234-abcdef")
    body = client.get("/api/v1/dashboard/summary").json()
    assert body["devices"]["total"] == 4
    masked = client.get("/api/v1/dashboard/summary", params={"lab_id": ctx["other"]["id"]})
    assert masked.status_code == 404
    outsider = "outsider-sum@college.example"
    make_user(db, email=outsider, role=Role.STAFF)
    db.commit()
    login(client, outsider, "password-1234-abcdef")
    empty = client.get("/api/v1/dashboard/summary").json()
    assert empty["devices"]["total"] == 0
    assert empty["alerts"] == {"open": 0, "acknowledged": 0, "resolved": 0}
    client.post("/api/v1/auth/logout")
    assert client.get("/api/v1/dashboard/summary").status_code == 401
    _login_as(client, db, "admin-sum2@college.example", Role.ADMIN)
    assert client.get("/api/v1/dashboard/summary", params={"lab_id": "nope"}).status_code == 422


def test_summary_writes_no_audit(client: TestClient, db: Session) -> None:
    _setup(client, db)
    before = len(db.scalars(select(AuditLog)).all())
    assert client.get("/api/v1/dashboard/summary").status_code == 200
    assert len(db.scalars(select(AuditLog)).all()) == before
