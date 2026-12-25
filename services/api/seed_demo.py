import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

# Ensure src is on python path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "src"))

from sqlalchemy import select
from labguard_api.database import get_session_factory
from labguard_api.models import (
    User, Role, Lab, LabMembership, Device, AgentCredential,
    Metric, MetricVolume, AlertRule, Alert, Incident, IncidentAlert, AuditLog
)
from labguard_api.security import hash_password, new_device_token, hash_device_token

def seed():
    if os.environ.get("APP_ENV", "development").strip().lower() == "production":
        raise RuntimeError("seed_demo.py is disabled when APP_ENV=production")
    SessionFactory = get_session_factory()
    db = SessionFactory()
    try:
        # Check if already seeded
        admin = db.scalars(select(User).where(User.email == "admin@college.example")).first()
        if admin:
            print("Database already contains admin@college.example")
            return

        now = datetime.now(timezone.utc)

        # 1. Users
        admin_user = User(
            id=uuid.uuid4(),
            email="admin@college.example",
            password_hash=hash_password("Password123!456"),
            display_name="Dr. Alan Vance (Admin)",
            role=Role.ADMIN,
            is_active=True,
            created_at=now - timedelta(days=7),
            updated_at=now - timedelta(days=7),
        )
        staff_user = User(
            id=uuid.uuid4(),
            email="instructor@college.example",
            password_hash=hash_password("Password123!456"),
            display_name="Prof. Sarah Connor (Staff)",
            role=Role.STAFF,
            is_active=True,
            created_at=now - timedelta(days=5),
            updated_at=now - timedelta(days=5),
        )
        db.add_all([admin_user, staff_user])
        db.flush()

        # 2. Labs
        lab1 = Lab(
            id=uuid.uuid4(),
            name="Ada Lovelace Lab 301",
            location="Engineering Hall, Room 301",
            is_active=True,
            created_at=now - timedelta(days=7),
            updated_at=now - timedelta(days=7),
        )
        lab2 = Lab(
            id=uuid.uuid4(),
            name="Turing Computing Center",
            location="Science Quad, Lab 102",
            is_active=True,
            created_at=now - timedelta(days=7),
            updated_at=now - timedelta(days=7),
        )
        db.add_all([lab1, lab2])
        db.flush()

        # Memberships
        db.add(LabMembership(user_id=admin_user.id, lab_id=lab1.id, role=Role.ADMIN))
        db.add(LabMembership(user_id=staff_user.id, lab_id=lab1.id, role=Role.STAFF))
        db.add(LabMembership(user_id=admin_user.id, lab_id=lab2.id, role=Role.ADMIN))
        db.add(LabMembership(user_id=staff_user.id, lab_id=lab2.id, role=Role.ADMIN))
        db.flush()

        # 3. Devices in Lab 1
        d1 = Device(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            hostname="adab-pc-01",
            display_name="Workstation 01 (Row A)",
            platform="Windows 11 Enterprise x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(seconds=15),
            created_at=now - timedelta(days=5),
            updated_at=now - timedelta(seconds=15),
        )
        d2 = Device(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            hostname="adab-pc-02",
            display_name="Workstation 02 (Row A)",
            platform="Windows 11 Enterprise x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(seconds=20),
            created_at=now - timedelta(days=5),
            updated_at=now - timedelta(seconds=20),
        )
        d3 = Device(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            hostname="adab-pc-03",
            display_name="Workstation 03 (Row B)",
            platform="Windows 10 Pro x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(seconds=240), # Stale
            created_at=now - timedelta(days=4),
            updated_at=now - timedelta(seconds=240),
        )
        d4 = Device(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            hostname="adab-pc-04",
            display_name="Workstation 04 (Row B)",
            platform="Windows 11 Enterprise x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(minutes=45), # Offline
            created_at=now - timedelta(days=4),
            updated_at=now - timedelta(minutes=45),
        )
        # Devices in Lab 2
        d5 = Device(
            id=uuid.uuid4(),
            lab_id=lab2.id,
            hostname="turing-pc-01",
            display_name="Linux Terminal 01",
            platform="Ubuntu 22.04.4 LTS x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(seconds=12),
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(seconds=12),
        )
        d6 = Device(
            id=uuid.uuid4(),
            lab_id=lab2.id,
            hostname="turing-pc-02",
            display_name="Linux Terminal 02",
            platform="Ubuntu 24.04 LTS x64",
            agent_version="0.1.0",
            is_active=True,
            last_seen_at=now - timedelta(seconds=25),
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(seconds=25),
        )
        d7 = Device(
            id=uuid.uuid4(),
            lab_id=lab2.id,
            hostname="turing-pc-03",
            display_name="Linux Terminal 03 (Unenrolled)",
            platform=None,
            agent_version=None,
            is_active=True,
            last_seen_at=None, # Never seen
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(days=1),
        )
        db.add_all([d1, d2, d3, d4, d5, d6, d7])
        db.flush()

        # Credentials
        for d in [d1, d2, d3, d4, d5, d6]:
            raw = new_device_token()
            db.add(AgentCredential(
                id=uuid.uuid4(),
                device_id=d.id,
                token_hash=hash_device_token(raw),
                created_at=now - timedelta(days=3),
                last_used_at=d.last_seen_at,
            ))
        db.flush()

        # Telemetry & Volume metrics (historical samples for graphs)
        for i in range(15):
            t = now - timedelta(minutes=i * 5)
            # adab-pc-01: normal load
            m1 = Metric(
                device_id=d1.id,
                cpu_percent=35.0 + (i % 5) * 2.5,
                memory_percent=52.0 + (i % 4) * 1.5,
                memory_used_bytes=8_500_000_000,
                memory_total_bytes=16_000_000_000,
                recorded_at=t,
            )
            db.add(m1)
            db.flush()
            db.add(MetricVolume(
                metric_id=m1.id,
                label="C:\\",
                disk_percent=45.2,
                used_bytes=230_000_000_000,
                total_bytes=512_000_000_000,
            ))

            # adab-pc-02: high CPU load
            m2 = Metric(
                device_id=d2.id,
                cpu_percent=88.5 if i < 4 else 65.0 + (i % 3) * 5.0,
                memory_percent=68.0,
                memory_used_bytes=10_800_000_000,
                memory_total_bytes=16_000_000_000,
                recorded_at=t,
            )
            db.add(m2)
            db.flush()
            db.add(MetricVolume(
                metric_id=m2.id,
                label="C:\\",
                disk_percent=62.4,
                used_bytes=320_000_000_000,
                total_bytes=512_000_000_000,
            ))
            db.add(MetricVolume(
                metric_id=m2.id,
                label="D:\\ (Projects)",
                disk_percent=28.1,
                used_bytes=280_000_000_000,
                total_bytes=1_000_000_000_000,
            ))

            # turing-pc-01: linux load
            m5 = Metric(
                device_id=d5.id,
                cpu_percent=18.0 + (i % 4) * 1.2,
                memory_percent=42.0,
                memory_used_bytes=6_700_000_000,
                memory_total_bytes=16_000_000_000,
                recorded_at=t,
            )
            db.add(m5)
            db.flush()
            db.add(MetricVolume(
                metric_id=m5.id,
                label="/",
                disk_percent=35.0,
                used_bytes=90_000_000_000,
                total_bytes=256_000_000_000,
            ))
        db.flush()

        # 4. Alert Rules
        rule_cpu = AlertRule(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            device_id=None,
            name="CPU High Threshold (>80%)",
            metric="cpu",
            threshold=80.0,
            consecutive_samples=2,
            severity="warning",
            is_enabled=True,
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(days=3),
        )
        rule_mem = AlertRule(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            device_id=None,
            name="Memory Saturation (>90%)",
            metric="memory",
            threshold=90.0,
            consecutive_samples=3,
            severity="critical",
            is_enabled=True,
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(days=3),
        )
        rule_presence = AlertRule(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            device_id=None,
            name="Workstation Offline Timeout (>120s)",
            metric="presence",
            threshold=120.0,
            consecutive_samples=1,
            severity="warning",
            is_enabled=True,
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(days=3),
        )
        db.add_all([rule_cpu, rule_mem, rule_presence])
        db.flush()

        # 5. Alerts
        # Open alert on adab-pc-02
        alert1 = Alert(
            id=uuid.uuid4(),
            rule_id=rule_cpu.id,
            device_id=d2.id,
            lab_id=lab1.id,
            state="open",
            severity="warning",
            triggered_value=88.5,
            threshold=80.0,
            opened_at=now - timedelta(minutes=15),
            acknowledged_at=None,
            acknowledged_by=None,
            resolved_at=None,
            resolved_by=None,
        )
        # Acknowledged alert on adab-pc-03
        alert2 = Alert(
            id=uuid.uuid4(),
            rule_id=rule_presence.id,
            device_id=d3.id,
            lab_id=lab1.id,
            state="acknowledged",
            severity="warning",
            triggered_value=240.0,
            threshold=120.0,
            opened_at=now - timedelta(minutes=4),
            acknowledged_at=now - timedelta(minutes=1),
            acknowledged_by=admin_user.id,
            resolved_at=None,
            resolved_by=None,
        )
        db.add_all([alert1, alert2])
        db.flush()

        # 6. Incident grouping alert1
        inc1 = Incident(
            id=uuid.uuid4(),
            lab_id=lab1.id,
            title="Workstation 02 Sustained High CPU in Lab 301",
            description="Computer Science students running heavy compiler threads; CPU spiked past 80% for multiple samples.",
            severity="warning",
            state="open",
            created_at=now - timedelta(minutes=12),
            updated_at=now - timedelta(minutes=12),
        )
        db.add(inc1)
        db.flush()
        db.add(IncidentAlert(incident_id=inc1.id, alert_id=alert1.id))
        db.flush()

        # 7. Audit logs
        db.add(AuditLog(
            actor_user_id=admin_user.id,
            action="user.created",
            entity_type="user",
            entity_id=str(staff_user.id),
            meta={"email": staff_user.email, "role": "staff"},
            created_at=now - timedelta(days=5),
        ))
        db.add(AuditLog(
            actor_user_id=admin_user.id,
            action="lab.created",
            entity_type="lab",
            entity_id=str(lab1.id),
            meta={"lab_id": str(lab1.id), "name": lab1.name},
            created_at=now - timedelta(days=7),
        ))
        db.add(AuditLog(
            actor_user_id=admin_user.id,
            action="device.registered",
            entity_type="device",
            entity_id=str(d2.id),
            meta={"hostname": d2.hostname, "lab_id": str(lab1.id)},
            created_at=now - timedelta(days=5),
        ))
        db.add(AuditLog(
            actor_user_id=admin_user.id,
            action="incident.created",
            entity_type="incident",
            entity_id=str(inc1.id),
            meta={"title": inc1.title, "lab_id": str(lab1.id)},
            created_at=now - timedelta(minutes=12),
        ))
        db.commit()
        print("Demo database successfully seeded!")
        print("Admin login: admin@college.example / Password123!456")
        print("Staff login: instructor@college.example / Password123!456")
    finally:
        db.close()

if __name__ == "__main__":
    seed()
