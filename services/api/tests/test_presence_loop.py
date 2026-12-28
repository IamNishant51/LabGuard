"""Background presence sweep: offline PCs raise alerts without any click."""

import asyncio
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from labguard_api.db import Base
from labguard_api.models import Alert, AlertRule, Device, Lab
from labguard_api.services import presence_loop


@pytest.fixture()
def factory(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(f"sqlite:///{(tmp_path / 'sweep.db').as_posix()}")
    Base.metadata.create_all(engine)
    made = sessionmaker(bind=engine, expire_on_commit=False)
    monkeypatch.setattr(presence_loop, "get_session_factory", lambda: made)
    yield made
    engine.dispose()


def _quiet_pc(factory: sessionmaker[Session]) -> None:
    with factory.begin() as db:
        lab = Lab(name="Lab A")
        db.add(lab)
        db.flush()
        stale = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.add(Device(lab_id=lab.id, hostname="pc-1", last_seen_at=stale))
        db.add(AlertRule(lab_id=lab.id, name="Offline", metric="presence", threshold=120.0))


def test_loop_opens_one_offline_alert_and_survives_a_failure(
    factory: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    _quiet_pc(factory)
    calls = 0
    real = presence_loop.sweep_once

    def flaky() -> dict[str, int]:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise RuntimeError("database restarting")
        return real()

    monkeypatch.setattr(presence_loop, "sweep_once", flaky)
    monkeypatch.setattr(presence_loop, "sweep_interval", lambda: 0.02)

    async def run() -> None:
        async with presence_loop.lifespan(FastAPI()):
            for _ in range(200):
                if calls >= 4:
                    return
                await asyncio.sleep(0.02)

    asyncio.run(run())
    assert calls >= 4
    with factory() as db:
        assert db.scalar(select(func.count()).select_from(Alert)) == 1


def test_sweep_keeps_a_lab_wide_rule_inside_its_own_lab(factory: sessionmaker[Session]) -> None:
    _quiet_pc(factory)
    with factory.begin() as db:
        other = Lab(name="Lab B")
        db.add(other)
        db.flush()
        db.add(Device(lab_id=other.id, hostname="pc-b"))
    assert presence_loop.sweep_once()["opened"] == 1
    with factory() as db:
        hosts = db.scalars(select(Device.hostname).join(Alert, Alert.device_id == Device.id)).all()
    assert hosts == ["pc-1"]


@pytest.mark.parametrize(
    ("raw", "expected"), [("", 30.0), ("0", 0.0), ("1", 5.0), ("60", 60.0), ("nan", 30.0), ("x", 30.0)]
)
def test_interval_parsing(monkeypatch: pytest.MonkeyPatch, raw: str, expected: float) -> None:
    monkeypatch.setenv("LABGUARD_PRESENCE_SWEEP_SECONDS", raw)
    assert presence_loop.sweep_interval() == expected
