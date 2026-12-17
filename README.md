# LabGuard
Permission-based computer-lab monitoring and incident management.

> **User & Operations Guide**: See [USAGE_GUIDE.md](file:///C:/Users/nisha/Desktop/LabGuard-OpenCode-Starter/USAGE_GUIDE.md) for complete step-by-step instructions on running, testing, and verifying all platform features.

## Components
- `apps/web`: Next.js + TypeScript dashboard.
- `services/api`: FastAPI REST API.
- `agent`: cross-platform Python agent using psutil, with Windows and Ubuntu/Linux support.
- PostgreSQL: durable storage.

## Supported lab environments

- The primary deployment is an approved central API on the college Ethernet/LAN. Internet access is not needed for normal telemetry once installed.
- For dual boot, install/configure the agent separately in Windows and Ubuntu. Only the currently booted OS reports.
- Windows 10/11 x64 and Ubuntu LTS x64 are the initial supported targets. Validate exact OS editions/builds and Python/runtime compatibility during the pilot; do not promise support for every historical Windows release.
- Ethernet-connected lab PCs send outbound telemetry to a central API on the college LAN. Internet access is not required for a LAN deployment.
- For a dual-boot PC, install/configure the agent separately inside Windows and Ubuntu. Only the currently booted OS can report. Use the same registered physical-computer record only if the admin wants one combined history; record the currently running OS on each heartbeat.

Read `AGENTS.md` first, then `docs/PLATFORM_SUPPORT.md`, then `docs/PRD.md`, `ARCHITECTURE.md`, `PLATFORM_SUPPORT.md`, `SECURITY.md`, `DATABASE.md`, `API_CONTRACT.md`, `AGENT_SPEC.md`, `UI_UX.md`, `IMPLEMENTATION_PLAN.md`, `TESTING.md`, and `DEPLOYMENT.md`.

## MVP
Authenticated staff dashboard; labs/devices; unique revocable agent credentials; CPU/RAM/disk telemetry; server-side online/stale/offline state; charts; threshold/missed-heartbeat alerts; incident lifecycle; CSV reports; audit trail; tests and deployment docs.

## Explicit non-goals
No remote shell, remote control, shutdown, arbitrary command execution, screenshots, keystrokes, browser history, personal files, or covert installation. Obtain lab-administrator approval before installing agents.

## Project toolchain (M1, approved targets)

- Node.js 22 LTS (`apps/web/.nvmrc`; `engines: node 22.x`). CI builds with Node 22.
- Python 3.12 (`requires-python ==3.12.*` in `services/api` and `agent`). Do not use Python 3.14 as a project runtime.
- PostgreSQL 16 (`postgres:16` in `infra/docker-compose.yml`).
- Next.js 14 + TypeScript strict mode; FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2; `psutil` + `httpx` reserved for the M5+ agent.

## Local setup (M1 scaffold)

Prerequisites: Git, Node.js 22 LTS, Python 3.12, Docker Desktop (for PostgreSQL).

1. Copy the environment template and set a local-only password (never commit real secrets):
   - `cp .env.example .env`, then edit `POSTGRES_PASSWORD` inside `.env`.
2. Start PostgreSQL 16:
   - `cd infra && docker compose up -d && docker exec <db-container> pg_isready -U labguard -d labguard`
3. Backend API:
   - `cd services/api && python -m venv .venv && .venv/Scripts/python -m pip install -e .[dev]` (Windows; use `.venv/bin/python` on Ubuntu)
   - Run: `.venv/Scripts/python -m uvicorn labguard_api.main:app --host 127.0.0.1 --port 8000`
   - Verify: `curl http://127.0.0.1:8000/api/v1/health` returns HTTP 200 with `status`, `server_time`, `version`.
4. Frontend web shell:
   - `cd apps/web && npm ci && npm run dev`
   - Open `http://localhost:3000`; the `/health` page reads the API at runtime (`NEXT_PUBLIC_API_BASE`, default `http://localhost:8000`) and reports reachability instead of showing data when the API is stopped.
5. Agent skeleton (packaging only in M1 — no collection):
   - `cd agent && python -m venv .venv && .venv/Scripts/python -m pip install -e .[dev] && .venv/Scripts/pytest -q`

Verification commands: API `ruff check .`, `mypy src`, `pytest -q`; agent `pytest -q`; web `npm run lint`, `npm run typecheck`, `npm run build`; infra `docker compose config` (provide `POSTGRES_PASSWORD` in env when validating).

## Database and auth (M2)

M2 adds users, labs, lab memberships, device identity records, and database-backed session auth (see `docs/DATABASE.md`, `docs/API_CONTRACT.md`, and ADR-007 in `docs/DECISIONS.md`).

Environment (API):
- `DATABASE_URL` (required, fail-fast): e.g. `postgresql+psycopg://labguard:<password>@localhost:5432/labguard`. Never commit real passwords; keep them in `.env` (see `.env.example`).
- `POSTGRES_PORT` (infra, default `5432`): host-side port mapped to the container. Change it if another PostgreSQL already listens on 5432 on the host.

Migrations (from `services/api`, with `DATABASE_URL` exported):
- Apply: `.venv/Scripts/python -m alembic upgrade head` (use `.venv/bin/python` on Ubuntu).
- Verify schema matches models: `alembic check` — must report "No new upgrade operations detected".
- Show applied revision: `alembic current`.
- Offline SQL preview (still requires `DATABASE_URL` to be set): `alembic upgrade head --sql`.

Initial-admin bootstrap (run once against a fresh database):
1. Start the API with `DATABASE_URL` pointing at the migrated database.
2. `POST /api/v1/auth/bootstrap` with `{ "email", "password" (min 12 chars, max 72 bytes), "display_name" }` returns `201` and the admin user.
3. Any later call returns `403 BOOTSTRAP_CLOSED`. After that, global admins create further accounts at `/api/v1/users` (or the Admin screen in the web app), create labs, and assign members; see `docs/API_CONTRACT.md`.

Security properties and limits (M2):
- Bcrypt cost-12 password hashing; opaque 256-bit session tokens, SHA-256 hash at rest, 12-hour expiry, logout revocation.
- Browser cookie `labguard_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure=False` until TLS is configured — `SameSite=Lax` is the current and only CSRF baseline (no CSRF tokens or Origin checks).
- Login is throttled per client IP (20 attempts / 60 s, per-process in-memory — not shared across API workers).
- Deactivated accounts cannot log in and their sessions are rejected by the per-request active-account check.
- Bootstrap concurrency is serialized by a PostgreSQL advisory lock; on other databases the check-then-insert runs without that lock.

## Device management and audit log (M3)

M3 adds lab-scoped device identity records and a write-only audit trail (see `docs/API_CONTRACT.md` Devices section and ADR-008 in `docs/DECISIONS.md`):

- `POST /api/v1/devices` (lab managers only) registers a device; identity is the (`lab_id`, `hostname`) pair, hostnames are stored lowercased, duplicates report `409 DEVICE_EXISTS`.
- `GET /api/v1/devices` lists with `lab_id`, `q` (hostname substring), and `is_active` filters plus pagination; `GET /api/v1/devices/{id}` retrieves one; `PATCH /api/v1/devices/{id}` (lab managers only) edits metadata or flips `is_active`. Identity fields cannot be changed. Cross-lab access reads as `404 DEVICE_NOT_FOUND`.
- Every registration, metadata change, deactivation, and reactivation writes an `audit_logs` row in the same transaction (migration `0002_m3_audit_logs`); there is no audit-read endpoint yet, and no device credentials or enrollment tokens exist until M4.

Run the M3 tests from `services/api`: `.venv/Scripts/python -m pytest -q tests/test_devices.py tests/test_migration.py` (use `.venv/bin/python` on Ubuntu).

## Device enrollment and heartbeat (M4)

M4 adds per-device bearer credentials and authenticated telemetry ingestion (see `docs/API_CONTRACT.md` Devices/Agent sections and ADR-009 in `docs/DECISIONS.md`):

- `POST /api/v1/devices/{id}/enrollment-token` (lab managers only) issues a bearer token; the raw token is returned exactly once and only its SHA-256 hash is stored. Credentials are reusable until revoked; `expires_at` stays NULL (no expiry enforced). Hash collision reports `503 TOKEN_COLLISION`.
- `POST /api/v1/devices/{id}/revoke-agent` (lab managers only) revokes all active credentials for the device; idempotent when nothing is active. Both endpoints write audit rows (`device.enrollment_issued`, `device.credential_revoked`) without secrets.
- `POST /api/v1/agent/heartbeat` accepts telemetry with a device bearer token only — no user session. Identity comes from the credential; body identity fields are ignored. Each accepted heartbeat writes one `metrics` row plus `metric_volumes` rows, stamps `recorded_at`/`last_seen_at`/`last_used_at` from the server clock, and refreshes reported platform/agent version in a single transaction. Auth failures are a uniform `401 UNAUTHENTICATED`; heartbeats write no audit rows. Rate limiting is deferred to M9.

Run the M4 tests from `services/api`: `.venv/Scripts/python -m pytest -q tests/test_enrollment.py tests/test_migration.py` (use `.venv/bin/python` on Ubuntu). Run the agent checks from `agent/`: `.venv/Scripts/pytest -q`.

## Monitoring agent (M5)

The foreground agent in `agent/src/labguard_agent/` validates its config, collects only approved metrics (CPU, memory, accessible local volumes, OS, agent version), and posts the exact M4 heartbeat with its device bearer token (see `docs/AGENT_SPEC.md` for variables, foreground run, provisioning, and troubleshooting):

- `cd agent && python -m venv .venv && .venv/Scripts/python -m pip install -e .[dev]` (Windows; use `.venv/bin/python` on Ubuntu)
- Configure `LABGUARD_API_BASE_URL` and `LABGUARD_AGENT_TOKEN` (from `POST /api/v1/devices/{id}/enrollment-token`, shown once), then run: `.venv/Scripts/python -m labguard_agent`
- Tests: `.venv/Scripts/pytest -q` (82 tests: config, collection, payload, client retry/auth, runner lifecycle; all mocked, no live PC or server needed)

There is no `LABGUARD_DEVICE_ID` — the server binds the heartbeat to the device via the bearer credential. Supported targets remain Windows 10/11 x64 and Ubuntu LTS x64 per `docs/PLATFORM_SUPPORT.md`; real-PC verification is still a pilot task (see `docs/TESTING.md`).

## Monitoring dashboard (M6)

M6 adds a read-only staff dashboard: device inventory with presence summary (`/devices`) and per-device detail with metric history charts (`/devices/[id]`). No new migration, no new dependencies, no agent changes (see ADR-010 in `docs/DECISIONS.md`).

- Inventory (`apps/web/app/devices/page.tsx`): table of devices the signed-in account may see (server-side `lab_id`/`q`/`is_active` filters, 25 rows per page), plus a presence summary computed from a bounded client inventory (pages of 100, capped at 2000 devices, same lab/active scope). Status filtering runs over that loaded inventory; other filters stay server-side. The table refreshes every 30 s with abort/cleanup and stale-response guards.
- Detail (`apps/web/app/devices/[id]/page.tsx`): device identity, latest readings, and hand-rolled SVG charts for CPU (%), memory (%), and one selectable disk volume (%). Null samples break the line instead of plotting as zero; each chart carries a text summary for assistive tech.
- History ranges: 1 hour, 6 hours, 24 hours, 7 days. The API window defaults to the last 24 h and may not exceed 7 days (`start` inclusive, `end` exclusive, naive timestamps assumed UTC). Pages are keyset-based (`limit` default 200, max 500; `next_cursor`, newest first), so newly arriving heartbeats never shift or duplicate pages. The detail page follows up to 5 × 500 rows per range and shows a truncation note when more samples exist. With more than one volume, a dropdown selects which volume the disk chart shows.
- Auth: `/login` posts credentials to `POST /api/v1/auth/login`; the session lives in the `HttpOnly` `labguard_session` cookie (no tokens in localStorage). History reads require the same human session and lab visibility as the device read — unknown or invisible devices return `404 DEVICE_NOT_FOUND` (membership cannot be probed). Agent bearer tokens are not accepted on the history endpoint. API errors surface only the contract `code`/`message`; internal details never reach the UI.
- Presence thresholds are application display defaults, not empirically validated values: `never_seen` (no heartbeat yet), `online` (heartbeat age ≤ 120 s), `stale` (120 s < age ≤ 600 s), `offline` (age > 600 s), computed from server-recorded `last_seen_at`. The API computes no status. See `apps/web/lib/status.ts` and `docs/ARCHITECTURE.md`.

Required services and configuration:
- PostgreSQL 16, the FastAPI API (`services/api`), and the Next.js web app (`apps/web`). The agent is needed only to produce live telemetry.
- API: `DATABASE_URL` (required, fail-fast), e.g. `postgresql+psycopg://labguard:<password>@localhost:5432/labguard` — never commit real passwords. Infra: `POSTGRES_PASSWORD`, `POSTGRES_PORT` (default `5432`). Web: `NEXT_PUBLIC_API_BASE` (default `http://localhost:8000`). Agent: `LABGUARD_API_BASE_URL`, `LABGUARD_AGENT_TOKEN` (from `POST /api/v1/devices/{id}/enrollment-token`, shown once).
- Migrations (from `services/api`, with `DATABASE_URL` exported): `.venv/Scripts/python -m alembic upgrade head` (use `.venv/bin/python` on Ubuntu); verify with `alembic check` (must report "No new upgrade operations detected"). M6 adds no migration — the `(device_id, recorded_at)` index from `0003` serves the history range scan.
- Local development: API `.venv/Scripts/python -m uvicorn labguard_api.main:app --host 127.0.0.1 --port 8000`; web `cd apps/web && npm ci && npm run dev` (open `http://localhost:3000`).

Verification commands (run from the package directory):
- Backend (from `services/api`): `.venv/Scripts/python -m pytest tests/` (full API suite); `.venv/Scripts/ruff check .`; `.venv/Scripts/mypy src`.
- Frontend (from `apps/web`): `npm run lint`; `npm run typecheck`; `npm run build`. The repo pins Node 22.x (`engines: node 22.x`); record the actual Node version when reporting results.
- Agent (from `agent/`): `.venv/Scripts/pytest -q`.

## Alerts, incidents, and rule administration (M7)

Backend: threshold alert rules (CPU/memory/disk/presence, lab-wide or device-scoped), heartbeat-driven evaluation with active-alert dedup, acknowledge/resolve lifecycle, presence sweep, and incident grouping (create from same-lab alerts, attach, acknowledge, resolve with notes). Frontend: `/alerts`, `/alerts/[id]`, `/incidents`, `/incidents/new`, `/incidents/[id]`, `/alert-rules`, plus the home `/` operational overview (presence, alert/incident summaries, recents, 30 s refresh). See `docs/API_CONTRACT.md`, ADR-011/ADR-012 in `docs/DECISIONS.md`, and the M7.5–M7.7 closeouts in `docs/TESTING.md`.

## Incident editing, CSV reports, and summary counts (M8)

- `PATCH /api/v1/incidents/{id}` (lab operators): edit title/description/severity; empty patch is a no-op with no audit row; explicitly clearing the description stores NULL; edits allowed in any state and audited (`tests/test_incident_update.py`).
- `GET /api/v1/reports/incidents.csv` (any member incl. viewers): filtered export (lab/state/severity/device), newest-first, 5000-row cap, per-row streaming, formula-guard escaping, no audit writes (`tests/test_reports_csv.py`). Download from the `/reports` page, which shows the live match count.
- `GET /api/v1/dashboard/summary` (any member): exact presence buckets plus alert/incident state counts, optional lab scope, one request per overview cycle (`tests/test_dashboard_summary.py`).
- Run the M8 tests from `services/api`: `.venv/Scripts/python -m pytest -q tests/test_incident_update.py tests/test_reports_csv.py tests/test_dashboard_summary.py` (use `.venv/bin/python` on Ubuntu).

## Administration UI and M9 hardening

Close the operational loop in the dashboard:

- `/admin` (global admins): create/list/update staff accounts (role, display name, deactivate/reactivate, password reset that also revokes their sessions), create/rename labs, assign lab members, and read the audit log with action/entity filters.
- `/devices`: lab managers can register an approved PC; `/devices/[id]` issues the one-time enrollment token (copy it into the agent config), revokes all agent credentials, and deactivates/reactivates the device.
- API behind those screens: `POST/GET/PATCH /api/v1/users`, `GET /api/v1/audit-logs`, `GET /api/v1/labs/{lab_id}/members` (see `docs/API_CONTRACT.md`, ADR-014 in `docs/DECISIONS.md`).
- `LABGUARD_COOKIE_SECURE=1` adds the `Secure` session-cookie flag. Leave it unset only for the plain-HTTP LAN pilot; set it in any HTTPS deployment.

Tests: `.venv/Scripts/python -m pytest -q tests/test_users.py tests/test_audit_logs.py tests/test_labs.py` (use `.venv/bin/python` on Ubuntu).

## CORS configuration (M6)

- `CORS_ORIGINS` (API, comma-separated): browser origins allowed to make
  credentialed dashboard calls. Actual code default (local development only):
  `http://localhost:3000,http://127.0.0.1:3000` (see `cors_origins()` in
  `services/api/src/labguard_api/main.py`).
- Production must set `CORS_ORIGINS` to the real trusted frontend origin(s),
  e.g. `CORS_ORIGINS=https://labguard.<college-lan>`.
- Wildcard origins (`*`) must not be used with cookie credentials; the API
  sends `allow_credentials=True` with an explicit origin list only.
- See `docs/DEPLOYMENT.md` for the deployment requirements and
  `services/api/tests/test_cors.py` for regression coverage.

Current limitations:
- Server-side summary counts are exact (no 2000-device cap); the devices table still pages 25 rows and filters status over the loaded inventory.
- Capped metric-history pagination: at most 5 × 500 samples per range on the detail page, with a visible truncation note.
- No frontend test framework is installed; UI states are verified by lint, type-check, build, and live browser verification.
- Windows/Ubuntu agent pilot testing on real lab PCs remains outstanding.
- TLS termination, `Secure` cookie enablement (`LABGUARD_COOKIE_SECURE=1`), backups/restore rehearsal, and an approved retention job are deployment work, not code.
- Throttles (login, heartbeat, CSV export) are per-process in-memory: the deployment assumes a single API worker.
- Heartbeat ingest and the audit viewer have no retention/archival job; the 30-day metric retention policy is still awaiting college approval.
