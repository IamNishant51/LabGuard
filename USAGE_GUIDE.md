# LabGuard User & Operations Guide

LabGuard is a privacy-first, read-only computer lab and workstation fleet monitoring system engineered for college computer labs, engineering departments, and university IT administrators.

---

## Quick Start (Run the Application)

### 1. Start the API Backend
From the repository root:
```powershell
cd services/api
# Run migrations (creates SQLite tables if using local development)
$env:DATABASE_URL="sqlite:///labguard.db"
.venv\Scripts\alembic upgrade head

# (Optional) Seed sample college labs and demo workstations
.venv\Scripts\python seed_demo.py

# Start FastAPI server
.venv\Scripts\python -m uvicorn labguard_api.main:app --port 8000
```
* Backend API: `http://127.0.0.1:8000`
* Interactive API Documentation (Swagger): `http://127.0.0.1:8000/docs`
* API Health Check: `http://127.0.0.1:8000/api/v1/health`

### 2. Start the Web Console
In a second terminal window:
```powershell
cd apps/web
npm run start
# Alternatively, for live development: npm run dev
```
* Web Console: `http://localhost:3000`

---

## Pre-Configured Test Accounts

If you ran `seed_demo.py`, the following test credentials are ready to use:

| Role | Email | Password | Access Level |
| :--- | :--- | :--- | :--- |
| **Global Admin** | `admin@college.example` | `Password123!456` | Full system privileges: Staff accounts, labs, audit trail, devices, rules, alerts, incidents. |
| **Lab Staff** | `instructor@college.example` | `Password123!456` | Lab manager permissions: Device enrollment, alert triage, incident response. |

---

## Features & Testing Walkthrough

### 1. Apple-Inspired Product Landing Page (`/`)
* **Gallery-Style Alternating Tiles**: Implements the photography-first Apple design system defined in `DESIGN-apple.md`:
  * **Global Nav Bar (44px, Pure Black)**: Pinned top navigation with subtle links and utility Sign In button.
  * **Frosted Sub-Nav (52px, Parchment @ 80%)**: Sticky glassmorphic bar with backdrop blur, category anchor links, and persistent Action Blue (`#0066cc`) pill CTA.
  * **Hero Tile (Canvas White)**: High-impact display headline (`56px / 600`), negative letter tracking, Action Blue pill CTA, ghost secondary pill, and a museum-grade collegiate fleet console preview resting on the surface with the signature Apple drop-shadow (`box-shadow: rgba(0, 0, 0, 0.22) 3px 5px 30px 0`).
  * **Real-time Telemetry Tile (Dark #272729)**: Showcases sub-second heartbeats, zero user overhead, and hardware metrics with Sky Link Blue (`#2997ff`) highlights.
  * **Privacy Architecture Tile (Parchment #f5f5f7)**: 3-column utility card grid detailing zero surveillance guarantee, SHA-256 revocable per-device tokens, and FERPA compliance.
  * **Autonomous Triage Tile (Dark #2a2a2c)**: Automated anomaly detection pipeline and incident workflow.
  * **Engineering Specs Tile (Canvas White)**: 4-column spec grid covering Windows/Ubuntu support, FastAPI + SQLAlchemy 2 backend, and bounded ring buffer queuing.
  * **Parchment Dense Footer (64px)**: 4-column scannable link directory with relaxed 2.41 line-height and institutional privacy fine-print.

### 2. Fleet Overview & Operations Dashboard (`/dashboard`)
* **Bento Grid Architecture**: Structured into modular, high-density Bento cards inspired by shadcn/ui and modern operations centers:
  * **Fleet Operational Health (Hero Bento Tile)**: Primary fleet capacity card featuring total workstation count, live percentage reporting gauge, multi-segment proportional health track (Online / Stale / Offline / Unenrolled), and direct action button.
  * **Incident Command (Bento Tile)**: Triage hub displaying active incident count, severity distribution, and pending alert counters with fast access to ticket creation.
  * **Status Metric Tiles (4-Column Bento Row)**: Discrete KPI cards for Total Fleet, Online & Active (with pulsing emerald indicator), Delayed / Stale, and Offline Critical.
  * **Recent Telemetry Alerts & Incidents Table**: High-density data grid with clean badges, monospace rule identifiers, and direct link to incident investigation.
* **Lab Scoping**: Filter by specific labs (e.g. `Ada Lovelace Lab 301` or `Turing Computing Center`).
* **Instant Sync**: Click **Sync Now** to immediately trigger an outbound refresh cycle with animated spinner.

### 3. Workstations Fleet Console (`/devices`)
* **Fleet Ledger**: Search workstations by hostname, filter by status, and view platform badges (`Windows 11`, `Ubuntu 22.04 LTS`).
* **Workstation Detail (`/devices/[id]`)**:
  * **Hardware Gauges**: Visual capacity progress bars for CPU load, RAM usage, and volume capacities (e.g., `C:\`, `D:\`).
  * **Telemetry History**: Hand-rolled SVG line charts with range selection (`1h`, `6h`, `24h`, `7d`).
  * **Agent Token Issuance**: Click **Issue enrollment token** to generate an opaque bearer secret. The raw token is presented once with a copy button; only its SHA-256 hash is saved.
  * **Credential Revocation**: Click **Revoke agent credentials** to instantly invalidate all active agent credentials.
  * **Deactivation**: Deactivate a decommissioned workstation to prevent further reporting.
* **Registration**: Expand **Register a device** to add a new workstation record.

### 3. Policy Alert Rules (`/alert-rules`)
* Configure threshold alert rules for:
  * `cpu` (% load)
  * `memory` (% usage)
  * `disk` (% capacity)
  * `presence` (heartbeat absence in seconds)
* Set **Consecutive Samples** requirement to eliminate transient spike noise.
* Toggle rules active/inactive instantly.

### 4. Policy Alerts (`/alerts` & `/alerts/[id]`)
* View incoming breaches detected during heartbeat ingestion.
* Inspect triggered value vs. threshold and device links.
* **Acknowledge alert**: Signals operator awareness (`OPEN` → `ACKNOWLEDGED`).
* **Resolve alert**: Concludes the alert (`ACKNOWLEDGED` → `RESOLVED`) with acting user attribution.

### 5. Incident Tracking (`/incidents`)
* Group related alerts into managed operational incidents.
* **Detail & Editing (`/incidents/[id]`)**: Update title, description, or severity. Attach additional alerts from the same lab.
* **Resolution**: Click **Resolve incident**, supply required resolution notes, and confirm.

### 6. Sanitized CSV Reports (`/reports`)
* Filter incidents by lab, device, status, or severity.
* Watch the live match count badge update in real-time.
* Click **⤓ Export Incidents (CSV)** to stream a sanitized CSV export. Formula-leading symbols (`=`, `+`, `-`, `@`, `|`, `%`) are escaped to prevent spreadsheet injection vulnerabilities.

### 7. Campus Administration & Audit Trail (`/admin`)
*(Global Administrator access required)*
* **Staff Directory**: Provision faculty/staff accounts, assign global roles (`Admin`, `Staff`, `Viewer`), trigger session-revoking password resets, or deactivate accounts.
* **Lab Spaces**: Create labs, update room locations, and assign staff memberships.
* **Security Audit Log**: Complete immutable audit trail capturing actor, timestamp, action (`user.created`, `device.registered`, `incident.resolved`), and sanitized metadata.

---

## Streaming Real Telemetry with the Python Agent

To stream telemetry from your local machine to the dashboard:

1. In the Web Console (`/devices`), click **Register a device** and enter your computer's hostname.
2. Open the newly registered workstation and click **Issue enrollment token**. Copy the token.
3. In a terminal:
```powershell
$env:LABGUARD_API_BASE_URL="http://127.0.0.1:8000"
$env:LABGUARD_AGENT_TOKEN="<PASTE_COPIED_TOKEN_HERE>"
cd agent
.venv\Scripts\python -m labguard_agent.main
```
The agent starts outbound metric collection using `psutil`, sending CPU %, RAM, and Disk volume capacities to the API every 30 seconds.

---

## Quality & Security Architecture

* **Strict Privacy Boundary**: The agent collects ONLY hostname, OS platform, CPU load %, RAM usage, disk volume sizes, and agent version. It NEVER collects keystrokes, screenshots, browser history, personal files, webcam/microphone data, or user accounts.
* **Zero Remote Execution**: No remote shell, arbitrary command execution, or remote shutdown capabilities exist by design.
* **Modern shadcn Light Design System**: Clean slate/zinc aesthetic, pure white cards on neutral canvas (`#f8fafc`), subtle micro-shadows, rounded pill badges, crisp Lucide SVG icons, and responsive Bento grids.
* **Zero Dependencies UI**: Built entirely with native semantic HTML, strict TypeScript, and accessible CSS tokens—no external bloated CSS or component bundles required.
* **WCAG Accessibility**: Full keyboard navigation, visible focus rings, tabular numbers, and full `prefers-reduced-motion` compliance.

---

## Verification & Test Commands

Run verification commands from the project root:

```powershell
# 1. API Backend Test Suite
cd services/api
$env:PYTHONPATH="."
.venv\Scripts\pytest -q
.venv\Scripts\ruff check .
.venv\Scripts\mypy src

# 2. Monitoring Agent Test Suite
cd ../../agent
.venv\Scripts\pytest -q
..\services\api\.venv\Scripts\ruff check agent
..\services\api\.venv\Scripts\mypy agent/src

# 3. Web Console Verification
cd ../apps/web
npm run lint
npm run typecheck
npm run build
```
