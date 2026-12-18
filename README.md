# LabGuard

**Simple, privacy-first computer lab monitoring and issue tracking for colleges.**

LabGuard lets lab assistants, teachers, and IT staff see which lab computers are online, check CPU / memory / disk health, get automatic alerts when something goes wrong, and track fixes — **without ever spying on students** (no screenshots, no keystrokes, no personal files, no browser history).

> Need a walkthrough for non-technical staff? See [USAGE_GUIDE.md](USAGE_GUIDE.md) or open **Help Guide** inside the web app (`/guide`).

---

## Quick Start (1-Step Launch)

### Windows
Double-click **`start.bat`** (or run `.\start.ps1` in PowerShell).

### Ubuntu / Linux
```bash
chmod +x start.sh
./start.sh
```

What the launcher does automatically:
1. Sets up the Python environment and database (`services/api/labguard.db` by default — PostgreSQL is optional).
2. Loads ready-to-use demo labs, computers, alerts, and staff logins (`seed_demo.py`).
3. Starts the backend server (`http://127.0.0.1:8000`) and web dashboard (`http://localhost:3000`).

### Demo Logins (for local testing & demo)
| Role | Email | Password | What they can do |
|---|---|---|---|
| **Admin** | `admin@college.example` | `Password123!456` | Full setup: manage staff accounts, labs, computers, rules, alerts, incidents, and activity history |
| **Lab Staff** | `instructor@college.example` | `Password123!456` | Add/connect computers, handle alerts, create & resolve incident tickets, export reports |

*(Tip: On the Sign-In page, click **Fill form** next to either account so you don't have to type it.)*

---

## How to Use LabGuard (5 Simple Steps)

1. **Sign In** at `http://localhost:3000/login` using the **Admin** or **Lab Staff** button.
2. **Check Lab Overview** (`/dashboard`) to see how many computers are **Online**, **Delayed**, **Offline**, or **Not connected**, plus any open alerts or incidents.
3. **Add & Connect a Real PC**:
   - Open **Computers** (`/devices`) → expand **+ Add a Lab Computer** → choose a lab and enter the PC's hostname (run `hostname` in Command Prompt / Terminal).
   - Click the computer in the list → click **Generate Setup Key** → copy the ready-to-paste Windows or Ubuntu command and run it on that PC. Live stats appear within 30 seconds.
4. **Set Alert Rules** (`/alert-rules`) using 1-click templates (e.g. *High CPU > 85%*, *Disk Full > 90%*, *PC Offline > 2 min*).
5. **Handle Alerts & Export Reports**:
   - Open **Alerts** (`/alerts`) to mark warnings as **Seen** or **Fixed**.
   - Group related alerts into a ticket under **Incidents** (`/incidents`) and write down how it was fixed.
   - Download clean Excel-ready spreadsheets under **Reports** (`/reports`).

---

## System Architecture (4 Clean Parts)

| Component | Folder | Technology | Role |
|---|---|---|---|
| **Web Console** | `apps/web` | Next.js 14, React 18, TypeScript | Browser UI for staff & admins |
| **Backend API** | `services/api` | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 | Authentication, validation, alert rules, reports (`/api/v1`) |
| **Monitoring Agent** | `agent` | Python 3.12, `psutil`, `httpx` | Runs on Windows 10/11 & Ubuntu LTS PCs; sends CPU/RAM/disk every 30s |
| **Database** | `infra` / `services/api` | PostgreSQL 16 (production) or SQLite (local demo) | Stores labs, devices, metrics, alerts, incidents, audit logs |

---

## Security & Privacy Guarantees

- **Zero Student Surveillance:** Only collects hostname, OS, CPU %, RAM %, disk space, agent version, and check-in timestamps. Never collects keystrokes, screenshots, files, browser history, webcam/mic, or student usernames.
- **No Remote Control:** No remote shell, shutdown, or command execution exists anywhere in the agent or API.
- **Safe Credentials:** Staff passwords use bcrypt (cost 12); sessions use `HttpOnly` cookies; each lab computer has its own revocable setup key stored only as a SHA-256 hash.
- **Audit Trail:** All account, lab, computer, rule, alert, and incident changes are recorded in an immutable activity log.

---

## Technical Verification & Tests

Run from the repository root:

```powershell
# 1. Backend API tests, lint, and type-check
cd services/api
$env:PYTHONPATH="."
.venv\Scripts\pytest -q
.venv\Scripts\ruff check .
.venv\Scripts\mypy src

# 2. Agent tests
cd ../../agent
.venv\Scripts\pytest -q

# 3. Web Console lint, type-check, and production build
cd ../apps/web
npm run lint
npm run typecheck
npm run build
```

For full engineering specifications, see the `docs/` directory (`PRD.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `AGENT_SPEC.md`, `DATABASE.md`, `SECURITY.md`, `DEPLOYMENT.md`).
