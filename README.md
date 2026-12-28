<p align="center">
  <img src="docs/images/banner.webp" alt="LabGuard. Know every lab PC. Respect every student." width="100%">
</p>

<p align="center">
  <strong>Simple, privacy-first computer lab monitoring and issue tracking for colleges.</strong>
</p>

<p align="center">
  <a href="https://github.com/IamNishant51/LabGuard/actions/workflows/ci.yml"><img src="https://github.com/IamNishant51/LabGuard/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#how-to-use-labguard">How to use it</a> &nbsp;·&nbsp;
  <a href="COLLEGE_TEST_GUIDE.md">Real lab test</a> &nbsp;·&nbsp;
  <a href="#security-and-privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="USAGE_GUIDE.md">Staff guide</a>
</p>

LabGuard shows lab staff which computers are online, how their CPU, memory and disks are doing, and what needs fixing. It never spies on students: no screenshots, no keystrokes, no personal files, no browser history.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.webp">
  <img src="docs/images/overview-light.webp" alt="Overview page: every lab computer with its status, plus recent alerts and incidents">
</picture>

## How it works

<img src="docs/images/how-it-works.webp" alt="Lab PCs send readings every 30 seconds to your server, and lab staff see which PC needs help" width="100%">

## Screenshots

| Computer | Alerts | Incident |
|---|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/computer-dark.webp"><img src="docs/images/computer-light.webp" alt="Computer page: CPU, memory and disk readings with history charts"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/alerts-dark.webp"><img src="docs/images/alerts-light.webp" alt="Alerts page: open and acknowledged alerts in a table"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/incident-dark.webp"><img src="docs/images/incident-light.webp" alt="Incident page: details, attached alerts and a box for the fix"></picture> |

Screenshots show the included demo data and follow your GitHub theme. The banner and "How it works" pictures are illustrations.

## Quick start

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

### Real lab test (other PCs can connect)
Double-click **`start-lan.bat`** (Windows). It uses a separate, empty database, asks you to create your own admin account, and prints the address other PCs should use. Lab PCs then run the small agent folder made by `agent\build-kit.bat`, with no Python or internet needed.

**Full steps and a test checklist: [COLLEGE_TEST_GUIDE.md](COLLEGE_TEST_GUIDE.md)**

### Demo Logins (for local testing & demo)
| Role | Email | Password | What they can do |
|---|---|---|---|
| **Admin** | `admin@college.example` | `Password123!456` | Full setup: manage staff accounts, labs, computers, rules, alerts, incidents, and activity history |
| **Lab Staff** | `instructor@college.example` | `Password123!456` | Handle alerts, create & resolve incidents and export reports in assigned labs. Adding computers and rules needs the Admin role in that lab |

*(Tip: On the Sign-In page, click **Admin demo** or **Staff demo** to sign in without typing.)*

## How to use LabGuard

1. **Sign In** at `http://localhost:3000/login` using the **Admin demo** or **Staff demo** button.
2. **Check Lab Overview** (`/dashboard`) to see how many computers are **Online**, **Delayed**, **Offline**, or **Not connected**, plus any open alerts or incidents.
3. **Add & Connect a Real PC**:
   - Open **Computers** (`/devices`) → **Add computer** → choose a lab and enter the PC's hostname (run `hostname` in Command Prompt / Terminal).
   - Click the computer in the list → click **Generate setup key**, then run `connect.bat` (Windows) or `connect.sh` (Ubuntu) on that PC with the address and key shown. Live stats appear within 30 seconds.
4. **Set Alert Rules** (`/alert-rules`) using 1-click templates (e.g. *High CPU > 85%*, *Disk Full > 90%*, *PC Offline > 2 min*).
5. **Handle Alerts & Export Reports**:
   - Open **Alerts** (`/alerts`) to **Acknowledge** a warning or **Mark as fixed**.
   - Group related alerts into a ticket under **Incidents** (`/incidents`) and write down how it was fixed.
   - Download clean Excel-ready spreadsheets under **Reports** (`/reports`).

## Architecture

| Component | Folder | Technology | Role |
|---|---|---|---|
| **Web Console** | `apps/web` | Next.js 16, React 19, TypeScript | Browser UI for staff & admins |
| **Backend API** | `services/api` | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 | Authentication, validation, alert rules, reports (`/api/v1`) |
| **Monitoring Agent** | `agent` | Python 3.12, `psutil`, `httpx` | Runs on Windows 10/11 & Ubuntu LTS PCs; sends CPU/RAM/disk every 30s |
| **Database** | `infra` / `services/api` | PostgreSQL 16 (production) or SQLite (local demo) | Stores labs, devices, metrics, alerts, incidents, audit logs |

## Security and privacy

- **Zero Student Surveillance:** Only collects hostname, OS, CPU %, RAM %, disk space, agent version, and check-in timestamps. Never collects keystrokes, screenshots, files, browser history, webcam/mic, or student usernames.
- **No Remote Control:** No remote shell, shutdown, or command execution exists anywhere in the agent or API.
- **Safe Credentials:** Staff passwords use bcrypt (cost 12); sessions use `HttpOnly` cookies; each lab computer has its own revocable setup key stored only as a SHA-256 hash.
- **Audit Trail:** All account, lab, computer, rule, alert, and incident changes are recorded in an immutable activity log.

## Run the tests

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

## License

Copyright (c) 2026 Nishant Unavane. All rights reserved.

This project is proprietary. No permission is granted to use, copy, modify, publish, distribute, sublicense, or sell this software, in whole or in part, without the prior written permission of Nishant Unavane. See the [LICENSE](LICENSE) file for details.

### AI agents and automated tools

AI agents, coding assistants, bots, scrapers, and other automated tools are **not permitted** to use, copy, reproduce, modify, train on, or generate derivative works from this project or its source code without the prior written permission of Nishant Unavane. This restriction applies to the people and organisations operating those tools as well.
