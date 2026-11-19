"""Metric-history tests (M6): bounded history, keyset paging, authz, secrecy."""

import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from labguard_api.models import LabMembership, Metric, MetricVolume, Role
from tests.conftest import login, make_user


def _admin(client: TestClient, db: Session) -> None:
    admin = make_user(db, email="admin@college.example", role=Role.ADMIN)
    login(client, admin.email, "password-1234-abcdef")


def _lab(client: TestClient, name: str = "Physics Lab") -> dict:
    response = client.post("/api/v1/labs", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def _device(client: TestClient, lab_id: str, hostname: str = "lab-pc-01") -> dict:
    response = client.post("/api/v1/devices", json={"lab_id": lab_id, "hostname": hostname})
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client: TestClient, device_id: str) -> dict:
    response = client.post(f"/api/v1/devices/{device_id}/enrollment-token")
    assert response.status_code == 201, response.text
    return response.json()


def _beat(token: str, cpu: float = 24.8, volumes: list[dict] | None = None) -> dict:
    vols = (
        volumes
        if volumes is not None
        else [
            {
                "label": "C:",
                "disk_percent": 71.4,
                "used_bytes": 250000000000,
                "total_bytes": 350000000000,
            }
        ]
    )
    return {
        "headers": {"Authorization": f"Bearer {token}"},
        "json": {
            "platform": "Windows",
            "agent_version": "0.4.0",
            "metrics": {"cpu_percent": cpu, "memory_percent": 68.2, "volumes": vols},
        },
    }


def _get(client: TestClient, device_id: str, query: str = ""):
    return client.get(f"/api/v1/devices/{device_id}/metrics{query}")


def _ts(moment: datetime) -> str:
    """URL-encode an ISO timestamp (`+00:00` must not travel as a raw `+`)."""
    return quote(moment.isoformat(), safe="")


def test_history_returns_heartbeat_with_volumes(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    beat = client.post("/api/v1/agent/heartbeat", **_beat(raw))
    assert beat.status_code == 200, beat.text

    response = _get(client, device["id"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["items"]) == 1
    row = body["items"][0]
    assert row["cpu_percent"] == 24.8
    assert row["memory_percent"] == 68.2
    assert "recorded_at" in row and row["recorded_at"]
    assert row["volumes"] == [
        {
            "label": "C:",
            "disk_percent": 71.4,
            "used_bytes": 250000000000,
            "total_bytes": 350000000000,
        }
    ]
    assert body["next_cursor"] is None
    assert set(row) == {
        "id",
        "recorded_at",
        "agent_timestamp",
        "cpu_percent",
        "memory_percent",
        "memory_used_bytes",
        "memory_total_bytes",
        "disk_percent",
        "disk_used_bytes",
        "disk_total_bytes",
        "volumes",
    }


def test_empty_history(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    response = _get(client, device["id"])
    assert response.status_code == 200, response.text
    assert response.json() == {"items": [], "next_cursor": None}


def test_start_end_filtering_and_boundaries(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    device_id = uuid.UUID(device["id"])
    base = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(hours=2)
    for offset_minutes, cpu in ((0, 10.0), (30, 20.0), (60, 30.0)):
        db.add(
            Metric(
                device_id=device_id,
                recorded_at=base + timedelta(minutes=offset_minutes),
                cpu_percent=cpu,
                memory_percent=50.0,
            )
        )
    db.flush()
    t0 = base
    t1 = base + timedelta(minutes=30)
    t2 = base + timedelta(minutes=60)

    # Inclusive start, exclusive end: [t1, t2) holds exactly the 30.0 row... no:
    # rows sit at t0, t1, t2; [t1, t2) matches only the t1 row.
    response = _get(client, device["id"], f"?start={_ts(t1)}&end={_ts(t2)}")
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert [row["cpu_percent"] for row in items] == [20.0]

    # Open window returns all three, newest first.
    response = _get(
        client,
        device["id"],
        f"?start={_ts(t0 - timedelta(minutes=1))}&end={_ts(t2 + timedelta(minutes=1))}",
    )
    assert response.status_code == 200, response.text
    assert [row["cpu_percent"] for row in response.json()["items"]] == [30.0, 20.0, 10.0]


def test_pagination_and_max_page_size(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    device_id = uuid.UUID(device["id"])
    # Explicit timestamps: heartbeat server clocks are too coarse to order
    # three back-to-back rows deterministically on every platform.
    base = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(minutes=10)
    for offset_minutes, cpu in ((0, 11.0), (1, 22.0), (2, 33.0)):
        db.add(
            Metric(
                device_id=device_id,
                recorded_at=base + timedelta(minutes=offset_minutes),
                cpu_percent=cpu,
                memory_percent=50.0,
            )
        )
    db.flush()

    first = _get(client, device["id"], "?limit=2").json()
    assert [row["cpu_percent"] for row in first["items"]] == [33.0, 22.0]
    assert first["next_cursor"]

    second = _get(client, device["id"], f"?limit=2&cursor={first['next_cursor']}").json()
    assert [row["cpu_percent"] for row in second["items"]] == [11.0]
    assert second["next_cursor"] is None

    assert _get(client, device["id"], "?limit=501").status_code == 422
    assert _get(client, device["id"], "?limit=0").status_code == 422
    assert _get(client, device["id"], "?cursor=not-a-cursor").status_code == 422


def test_invalid_timestamps_and_ranges(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    now = datetime.now(timezone.utc)
    cases = [
        "?start=not-a-time",
        "?end=2026-13-99T99%3A99%3A99Z",
        f"?start={_ts(now)}&end={_ts(now - timedelta(hours=1))}",
        f"?start={_ts(now)}&end={_ts(now)}",
        f"?start={_ts(now - timedelta(days=8))}&end={_ts(now)}",
    ]
    for query in cases:
        response = _get(client, device["id"], query)
        assert response.status_code == 422, (query, response.text)
        assert "error" in response.json()


def test_unauthenticated_history_is_401(client: TestClient) -> None:
    assert _get(client, str(uuid.uuid4())).status_code == 401


def test_role_access_viewer_staff_admin(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    assert client.post("/api/v1/agent/heartbeat", **_beat(raw)).status_code == 200

    for email, role in (
        ("viewer@college.example", Role.VIEWER),
        ("staffer@college.example", Role.STAFF),
    ):
        user = make_user(db, email=email, role=role)
        db.add(LabMembership(user_id=user.id, lab_id=uuid.UUID(lab["id"]), role=role))
        db.flush()
        member_client = TestClient(client.app)
        login(member_client, email, "password-1234-abcdef")
        response = member_client.get(f"/api/v1/devices/{device['id']}/metrics")
        assert response.status_code == 200, (role, response.text)
        assert len(response.json()["items"]) == 1

    # Non-member viewer cannot see it: masked as missing.
    outsider = make_user(db, email="outsider@college.example", role=Role.VIEWER)
    outsider_client = TestClient(client.app)
    login(outsider_client, outsider.email, "password-1234-abcdef")
    response = outsider_client.get(f"/api/v1/devices/{device['id']}/metrics")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DEVICE_NOT_FOUND"


def test_cross_lab_access_is_masked(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab_a = _lab(client, "Lab A")
    lab_b = _lab(client, "Lab B")
    device = _device(client, lab_a["id"])
    insider = make_user(db, email="insider@college.example", role=Role.VIEWER)
    db.add(LabMembership(user_id=insider.id, lab_id=uuid.UUID(lab_b["id"]), role=Role.VIEWER))
    db.flush()
    insider_client = TestClient(client.app)
    login(insider_client, insider.email, "password-1234-abcdef")
    response = insider_client.get(f"/api/v1/devices/{device['id']}/metrics")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DEVICE_NOT_FOUND"


def test_disabled_device_history_stays_visible(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    assert client.post("/api/v1/agent/heartbeat", **_beat(raw)).status_code == 200
    patch = client.patch(f"/api/v1/devices/{device['id']}", json={"is_active": False})
    assert patch.status_code == 200, patch.text
    response = _get(client, device["id"])
    assert response.status_code == 200, response.text
    assert len(response.json()["items"]) == 1


def test_volume_history_multiple_volumes(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    vols = [
        {"label": "D:", "disk_percent": 10.0, "used_bytes": 10, "total_bytes": 100},
        {"label": "C:", "disk_percent": 20.0, "used_bytes": 20, "total_bytes": 100},
    ]
    assert client.post("/api/v1/agent/heartbeat", **_beat(raw, volumes=vols)).status_code == 200
    row = _get(client, device["id"]).json()["items"][0]
    # Volumes serialize deterministically by label regardless of insert order.
    assert [volume["label"] for volume in row["volumes"]] == ["C:", "D:"]


def test_stable_ordering_when_timestamps_equal(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    device_id = uuid.UUID(device["id"])
    moment = datetime.now(timezone.utc).replace(microsecond=0)
    db.add(Metric(device_id=device_id, recorded_at=moment, cpu_percent=1.0, memory_percent=1.0))
    db.add(Metric(device_id=device_id, recorded_at=moment, cpu_percent=2.0, memory_percent=2.0))
    db.flush()
    items = _get(client, device["id"]).json()["items"]
    assert len(items) == 2
    # Tie-break is id DESC: the later insert sorts first, every time.
    assert items[0]["id"] > items[1]["id"]
    assert [row["cpu_percent"] for row in items] == [2.0, 1.0]


def test_no_credential_fields_leak(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    assert client.post("/api/v1/agent/heartbeat", **_beat(raw)).status_code == 200
    response = _get(client, device["id"])
    assert response.status_code == 200, response.text
    assert raw not in response.text
    lowered = response.text.lower()
    for secret in ("token_hash", "token", "password", "session", "credential", "audit"):
        assert secret not in lowered, secret


def test_unknown_device_is_404(client: TestClient, db: Session) -> None:
    _admin(client, db)
    response = _get(client, str(uuid.uuid4()))
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DEVICE_NOT_FOUND"
    assert _get(client, "not-a-uuid").status_code == 422


def test_metric_volumes_cascade_with_metric(client: TestClient, db: Session) -> None:
    _admin(client, db)
    lab = _lab(client)
    device = _device(client, lab["id"])
    raw = _issue(client, device["id"])["token"]
    assert client.post("/api/v1/agent/heartbeat", **_beat(raw)).status_code == 200
    assert db.scalars(select(Metric)).one() is not None
    assert db.scalars(select(MetricVolume)).all() != []
    # SQLite leaves FK enforcement off by default; production PostgreSQL
    # enforces ON DELETE CASCADE. Enable it so this test proves the mapping
    # (the pragma is a no-op inside a transaction, hence the commit first).
    db.commit()
    db.execute(text("PRAGMA foreign_keys=ON"))
    db.delete(db.scalars(select(Metric)).one())
    db.flush()
    assert db.scalars(select(MetricVolume)).all() == []
