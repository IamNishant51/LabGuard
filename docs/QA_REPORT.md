# LabGuard Full-Stack QA & Audit Report (AI Fix Backlog)

**Date:** 2026-12-17  
**Environment:** Windows host, Python `3.12.10`, Node `v24.18.0` (project pins `22.x`), Playwright Chromium `151.0.7922.34`, SQLite local scratch databases (PostgreSQL 16 not started in this pass).  
**Purpose:** Machine-actionable audit and verification report produced for future AI agent fix passes. Every finding below was directly observed in files read or commands executed during this session.

---

## 1. Verification Matrix Summary

| Layer | Check / Command | Outcome | Notes |
|---|---|---|---|
| **API** | `.venv\Scripts\pytest -q` | **PASS** | `184 passed, 1 warning in 119.08s` (`pythonpath = ["."]` added) |
| **API** | `.venv\Scripts\ruff check .` | **PASS** | `All checks passed!` |
| **API** | `.venv\Scripts\mypy src` | **PASS** | `Success: no issues found in 24 source files` |
| **API** | `alembic check` (with `$env:DATABASE_URL`) | **PASS** | `No new upgrade operations detected.` (`0004_m7_alerts_incidents (head)`); `alembic/env.py` now calls `load_dotenv()` |
| **Agent** | `.venv\Scripts\pytest -q` | **PASS** | `82 passed in 0.91s` |
| **Agent** | `ruff check .` & `mypy src` (via API venv) | **PASS** | `All checks passed!`, `Success: no issues found in 7 source files` |
| **Web** | `npm run lint` & `npm run typecheck` | **PASS** | `No ESLint warnings or errors`, `tsc --noEmit` exited `0` |
| **Web** | `npm run build` (clean, after removing `.next`) | **PASS** | Built all 14 routes cleanly |
| **Infra** | `docker compose config` (`POSTGRES_PASSWORD=dummy`) | **PASS** | Exited `0` (verified in prior pass; untouched) |
| **Live E2E** | Fresh DB bootstrap -> real Windows agent + simulated Ubuntu & Dual-Boot agents | **PASS (29/29)** | Real Windows agent now triggers disk alerts from `volumes[]`, dedup, auto-recovery, dual-boot, CSV guard, RBAC, revocation, session invalidation |
| **Browser E2E** | Playwright across all 14 routes + `/alerts` sweep + `/devices/[id]` display name + `/incidents/new` + `/admin` CRUD | **PASS (27/27 + 3/3)** | 0 uncaught page errors, 0 HTTP 5xx/404, 0 broken images, 0 mobile horizontal overflow, 1 `/auth/me` on `/`, 0 on `/login` |

---

## 2. Prioritized Findings & Fix Status

> **Resolution Pass (2026-12-17):** Fixed **P0-1**, **P0-2**, **P0-3**, **P1-1**, **P1-2**, **P1-3**, **P1-4**, **P1-5**, **P2-2**, **P2-3** (build cache cleanup), and **P2-6** (duplicate/unused file cleanup). **P2-1**, **P2-4**, and **P2-5** are documented YAGNI/by-design bounds. Section 3 items require running Docker / Linux / Node 22 / target hardware.

### P0 — Critical / High Functional & CI Failures

#### [P0-1] Disk Alert Rules Never Trigger for Real Agents — **RESOLVED**
- **Locations:**
  - `agent/src/labguard_agent/payload.py` (lines 57–59)
  - `services/api/src/labguard_api/services/alert_evaluator.py` (lines 93–101, 178–196, 217–234)
- **Observed Behavior:**
  - `build_heartbeat_payload` always sets `"disk_percent": None, "disk_used_bytes": None, "disk_total_bytes": None`, placing all disk readings inside `metrics.volumes[]`.
  - `alert_evaluator.py` evaluates `AlertMetric.DISK` strictly against `Metric.disk_percent`.
  - **Live Reproduction:** Created a lab-wide `disk > 5%` rule (`consecutive_samples=1`) and ran the real `labguard_agent` on Windows (which reported volume `C:` usage > 5%). `Metric.disk_percent` stored `NULL` and **0 alerts fired**.
- **Root Cause:** Schema/payload contract mismatch between agent volume reporting and server-side disk rule evaluation.
- **Recommended Fix:**
  - Either: (a) evaluate `AlertMetric.DISK` in `alert_evaluator.py` against the **maximum `disk_percent` across `MetricVolume` rows** for each recent heartbeat (when `Metric.disk_percent` is `NULL`, fall back to `max(v.disk_percent for v in metric.volumes)`), **and/or** (b) have `agent/src/labguard_agent/payload.py` also populate top-level `disk_percent` (e.g., max volume usage or root/system volume) if desired. Doing (a) on the API fixes all existing and future agents without breaking backward compatibility. Add a test in `services/api/tests/test_alert_evaluator.py` covering a volume-only heartbeat triggering a `disk` rule.

#### [P0-2] API `pytest` Collection Fails Without `PYTHONPATH=.` or `python -m pytest` — **RESOLVED**
- **Locations:**
  - `services/api/pyproject.toml` (lines 31–32)
  - `.github/workflows/ci.yml` (line 31: `run: pytest -q`)
  - `README.md` (line 53: `pytest -q`)
- **Observed Behavior:** Running `services/api/.venv/Scripts/pytest -q` directly (as configured in CI) fails with `17 errors during collection`: `ModuleNotFoundError: No module named 'tests'` because `tests/*.py` import `from tests.conftest import ...` while CWD is not on `sys.path` for the `pytest` console script.
- **Recommended Fix:** Add `pythonpath = ["."]` under `[tool.pytest.ini_options]` in `services/api/pyproject.toml` (native pytest >=7 feature, zero code changes).

#### [P0-3] API `ruff check .` Fails (CI Broken) + Undeclared `python-dotenv` Dependency + `alembic` Ignores `.env` — **RESOLVED**
- **Locations:**
  - `services/api/src/labguard_api/database.py` (lines 9, 13–15)
  - `services/api/seed_demo.py` (line 18)
  - `services/api/pyproject.toml` (lines 6–15)
  - `services/api/alembic/env.py` (lines 1–33)
- **Observed Behavior:**
  1. `ruff check .` fails with 3 errors: `seed_demo.py:18:5 F841` (`engine` unused) and `database.py:14-15 E402` (imports after `load_dotenv()`).
  2. `database.py` imports `from dotenv import load_dotenv`, but `python-dotenv` is **not declared** in `services/api/pyproject.toml` dependencies (only present transitively via `uvicorn[standard]`).
  3. `alembic/env.py` does **not** call `load_dotenv()`, so running `.venv\Scripts\python -m alembic current` or `upgrade head` fails with `RuntimeError: DATABASE_URL is not set...` even when `services/api/.env` exists.
- **Recommended Fix:**
  - Remove unused `engine = get_engine()` in `services/api/seed_demo.py:18`.
  - Move `load_dotenv()` below all imports in `database.py` (inside `get_database_url()` or after imports), or call `load_dotenv()` inside both `database.py` (after top-level imports) and `alembic/env.py`.
  - Either declare `"python-dotenv>=1.0,<2.0"` in `services/api/pyproject.toml` or remove `load_dotenv()` if env vars are expected from shell/compose (note: `USAGE_GUIDE.md` sets `$env:DATABASE_URL` explicitly; if `.env` support is desired, declare `python-dotenv` and load it consistently in both `database.py` and `alembic/env.py`).

---

### P1 — Medium Functional, UX, & `AGENTS.md` Compliance Issues

#### [P1-1] Presence Alert Rules Have No UI Trigger and No Background Scheduler — **RESOLVED (UI trigger)**
- **Locations:**
  - `services/api/src/labguard_api/routers/alerts.py` (lines 50–74: `POST /api/v1/alerts/presence-sweep`)
  - `apps/web/lib/api.ts` (has no `presenceSweep` client method)
  - `apps/web/app/alerts/page.tsx`, `apps/web/app/alert-rules/page.tsx`
- **Observed Behavior:** Creating a `presence` alert rule in `/alert-rules` creates the rule, but because there is no background scheduler (`docs/ARCHITECTURE.md` line 50) and no "Run presence sweep" button in the web console, silent/offline devices **never generate presence alerts** during normal UI usage unless an operator manually calls `POST /api/v1/alerts/presence-sweep` outside the UI.
- **Recommended Fix:** Add `api.presenceSweep(labId?)` in `apps/web/lib/api.ts` and a `"Run presence sweep"` operator/admin action button on `/alerts` (or `/alert-rules`) that calls `POST /api/v1/alerts/presence-sweep` and refreshes the alert list with the returned `{ evaluated_devices, opened, resolved }` summary. (Alternatively/additionally, document clearly or add an optional lightweight periodic sweep if desired—check `docs/ARCHITECTURE.md` first.)

#### [P1-2] Landing Page Violates `AGENTS.md` Anti-Mock & Technical Accuracy Rules — **RESOLVED**
- **Locations:**
  - `apps/web/app/page.tsx` (lines 110–219, 230–231, 251–253, 444–463, 531–533, 551, 571–572, 638–723)
  - `AGENTS.md` (lines 22, 45: *"Never present mock metrics as real. Label demo data clearly."*, *"No dead buttons or fake functionality"*)
- **Observed Behavior:**
  1. The Hero console preview shows `"Live Telemetry"` with a pulsing green dot and hardcoded stats (`Turing Lab 101 32 / 32`, `turing-pc-01.cs.campus ... 2s ago ... Online`) with **no visible "Sample Preview / Demo Data" label**.
  2. Technical claims contradict the actual implementation:
     - `"Heartbeat interval: 10s ± 1s jitter"` / `"10s Continuous Beats"` -> actual agent default is **30s** (`agent/src/labguard_agent/config.py:22`), no jitter on normal loop.
     - `"Bounded queue discards duplicate samples while tracking latency drift"` -> `agent/src/labguard_agent/runner.py` has **no queue** (drops failed samples after bounded retry) and does **not** track latency drift.
     - `"Calculates moving averages to prevent transient false alarms"` -> `alert_evaluator.py` uses **consecutive threshold samples** (`1–10`), not moving averages.
     - `"Native Windows WMI/CIM and Linux /proc collector stdlib parsing"` -> `agent/src/labguard_agent/collect.py` uses **`psutil`**, not WMI/CIM or stdlib `/proc` parsing.
     - `"under 15MB resident RAM usage"` and `"sub-5ms API response latency"` -> unverified/unmeasured performance claims.
     - Footer links `"Windows MSI Agent Setup"`, `"Ubuntu Systemd Service"`, `"Zero Surveillance Whitepaper"`, `"FERPA Compliance Checklist"` point only to `#specs` or `#privacy` anchors (no MSI installer or systemd unit exists in the repo).
- **Recommended Fix:** Label the hero preview clearly as `"Sample Fleet Preview (Illustrative)"`, remove the pulsing `"Live Telemetry"` claim on static mock data, align all copy with actual implemented behavior (`30s` default cadence, `psutil` cross-platform collection, consecutive-sample threshold evaluation, bounded retry with no local queue), and update footer links to honest destinations (or existing docs/sections).

#### [P1-3] Incident Creation UI Lists Already-Attached & Resolved Alerts Without Indication — **RESOLVED**
- **Locations:**
  - `apps/web/app/incidents/new/page.tsx` (lines 10–13, 53–58, 225–237)
- **Observed Behavior:**
  - `NewIncidentPage` fetches all alerts for the selected lab (`api.alerts({ lab_id: labId, page: 1, page_size: 100 })`) and lets the operator select any of them.
  - Alerts already attached to an active incident are not marked or filtered out, so selecting one causes a `409 ALERT_ALREADY_ATTACHED` error on form submission (reproduced live during Playwright run #2).
  - `alertLabel()` displays raw UTC ISO timestamps (`a.opened_at`) and omits device hostname, making it hard to identify which machine fired which alert.
- **Recommended Fix:** Format `opened_at` with `toLocaleString()`, resolve device hostnames in `NewIncidentPage` (via `api.devices`), and either filter out alerts attached to active incidents (if backend exposes `incident_id` or `unattached` filter) or clearly surface the 409 guidance inline.

#### [P1-4] Device Metadata (`display_name`) Cannot Be Edited in the UI — **RESOLVED**
- **Locations:**
  - `apps/web/app/devices/[id]/page.tsx` (lines 325–383)
  - `services/api/src/labguard_api/routers/devices.py` (lines 149–191: `PATCH /api/v1/devices/{id}`)
- **Observed Behavior:** The API supports updating `display_name`, `platform`, `agent_version`, and `is_active`, and `apps/web/lib/api.ts` exports `api.updateDevice()`, but `/devices/[id]` only wires `is_active` (`Deactivate device` / `Reactivate device`). There is no UI form to edit `display_name`.
- **Recommended Fix:** Add an inline `"Edit details"` form on `/devices/[id]` for `display_name` (and optionally `platform`/`agent_version` only when not auto-populated, or just `display_name`).

#### [P1-5] Unauthenticated Pages Fire Repeated `401` Requests on Mount — **RESOLVED**
- **Locations:**
  - `apps/web/components/TopBar.tsx` (lines 15–29)
  - `apps/web/components/LandingAuth.tsx` (lines 7–28, 30–32, 110–112)
- **Observed Behavior:**
  1. `TopBar` calls `api.me()` even when `pathname === "/login"` or `pathname === "/"` (where `TopBar` returns `null` on line 50!), generating `401 Unauthorized` console errors on every unauthenticated visit.
  2. On `/`, `LandingNavAuth` and `LandingHeroAuth` **both** call `useAuthStatus()`, issuing **two simultaneous `GET /api/v1/auth/me` calls** (and two `401` console errors when logged out).
- **Recommended Fix:**
  - Skip `api.me()` in `TopBar` when `pathname === "/"` or `pathname === "/login"`.
  - Lift `useAuthStatus()` once into a client wrapper or share a single request/state on `/` so `/api/v1/auth/me` is called at most once.

---

### P2 — Minor Polish, Consistency, & Edge Cases

#### [P2-1] `Device.platform` 32-Char Limit Is Tight for OS Strings — **DEFERRED (YAGNI)**
- **Locations:** `services/api/src/labguard_api/models.py:137`, `services/api/src/labguard_api/schemas.py:18,336`, `agent/src/labguard_agent/payload.py:21-28`
- **Details:** `platform` is `String(32)`. Real agents send `"Windows"` / `"Linux"` (5–7 chars), so current agent heartbeats fit with ample margin. Widening the DB column via a new migration is deferred unless full OS edition strings are added.

#### [P2-2] `health/page.tsx` Duplicates `API_BASE` Constant — **RESOLVED**
- **Locations:** `apps/web/app/health/page.tsx:12` vs `apps/web/lib/api.ts:9`
- **Details:** `health/page.tsx` re-declares `const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";` instead of importing `API_BASE` from `../../lib/api`. Minor DRY cleanup.

#### [P2-3] `next build` Fails on Stale `.next` Cache + Node Version Drift — **RESOLVED (prebuild) / OPEN (Node 22 LTS)**
- **Locations:** `apps/web/package.json:6-12`, `apps/web/.nvmrc`
- **Details:**
  - Added `"prebuild"` in `apps/web/package.json` (`fs.rmSync('.next',{recursive:true,force:true})`) so `npm run build` always starts from a clean `.next` directory and avoids stale `_document` errors.
  - Host runs Node `v24.18.0` while `engines` pins `node 22.x`. Verify CI or final build under Node 22 LTS before submission.

#### [P2-4] Client-Side Inventory / Dropdown Caps (`100` / `2000`)
- **Locations:**
  - `apps/web/app/admin/page.tsx:83,89` (`users` and `labs` fetch only `page_size: 100`)
  - `apps/web/app/alerts/page.tsx:26`, `apps/web/app/incidents/page.tsx:26`, `apps/web/app/alert-rules/page.tsx:21`, `apps/web/app/reports/page.tsx:30` (name-map dropdowns fetch `page_size: 100`)
  - `apps/web/app/devices/page.tsx:22` (`INVENTORY_CAP = 2000`)
- **Details:** Fine for college-lab scale (30–200 PCs, <100 staff), and `/admin` & `/devices` already display a note when totals exceed the cap; worth keeping in mind if a lab/school exceeds 100 devices or 100 staff accounts (where filter dropdowns or name maps would truncate beyond 100).

#### [P2-5] Alert Rule Scope Cannot Be Broadened Back to "Whole Lab" After Narrowing
- **Locations:** `services/api/src/labguard_api/routers/alert_rules.py:157-162`, `apps/web/app/alert-rules/page.tsx:579-580`
- **Details:** By design (`"scope is set-only"`), `AlertRulePatch` treats `device_id: null` as omitted rather than clearing `device_id` back to whole-lab, and there is no `DELETE /api/v1/alert-rules/{id}` endpoint. If an admin narrows a rule to one device by mistake, they must disable it and create a new rule.

#### [P2-6] Uncommitted Workspace Files Cleaned Up — **RESOLVED (redundancy removed)**
- **Details:** Deleted duplicate root `DESIGN.md` (byte-identical to `docs/DESIGN.md`) and unused untracked `apps/web/components.json` (no Tailwind/shadcn dependencies in `apps/web/package.json`). Review remaining `git status` changes before committing.

---

## 3. Pilot / Physical Environment Items Still Unverified Locally

Per `docs/TESTING.md` and `docs/PLATFORM_SUPPORT.md`, the following require real target hardware / running Docker / deployment validation outside this Windows session (Docker CLI `29.6.2` is installed, but the Docker Desktop Linux engine daemon is not running):
1. **PostgreSQL 16 integration run** (`alembic upgrade head`, advisory lock bootstrap race, `timestamptz` comparisons vs SQLite).
2. **Real Ubuntu LTS x64 agent execution** (Linux pseudo-filesystem filtering `_PSEUDO_FSTYPES`, systemd unit setup, real `/proc` / mount points).
3. **Dual-boot physical PC reboot test** (Windows -> Ubuntu reporting against same or separate device record over college Ethernet/LAN).
4. **HTTPS + `LABGUARD_COOKIE_SECURE=1` + reverse proxy** verification and multi-worker rate-limit note (currently in-memory per process).
5. **Node 22 LTS** clean `npm ci && npm run build` verification.

---

## 4. Applied Fix Status Summary

All targeted issues below were fixed and re-verified on 2026-12-17:
1. **P0-1 (`alert_evaluator.py`, `test_alerts.py`)** — **Fixed**: `_recent_values` evaluates `AlertMetric.DISK` with `coalesce(max(Metric.disk_percent), max(MetricVolume.disk_percent))`.
2. **P0-2 (`services/api/pyproject.toml`)** — **Fixed**: Added `pythonpath = ["."]` under `[tool.pytest.ini_options]`.
3. **P0-3 (`database.py`, `seed_demo.py`, `alembic/env.py`, `pyproject.toml`)** — **Fixed**: Cleaned up lint errors, declared `python-dotenv`, and added `load_dotenv()` in `alembic/env.py`.
4. **P1-1 (`alerts.py` UI + `api.ts`)** — **Fixed**: Added `api.presenceSweep` and `"Run presence sweep"` button on `/alerts`.
5. **P1-2 (`apps/web/app/page.tsx`)** — **Fixed**: Labeled sample preview explicitly (`Sample Preview · Illustrative Data`) and aligned copy (`30s` cadence, `psutil`, consecutive samples, bounded retry).
6. **P1-3 (`routers/alerts.py`, `incidents/new/page.tsx`, `docs/API_CONTRACT.md`)** — **Fixed**: Added `?unattached=true` filter on `GET /api/v1/alerts` and resolved rule/device labels + local timestamps.
7. **P1-4 (`devices/[id]/page.tsx`)** — **Fixed**: Added inline `"Edit name"` form for `display_name`.
8. **P1-5 (`TopBar.tsx`, `LandingAuth.tsx`)** — **Fixed**: Skipped `/auth/me` on `/` and `/login` in `TopBar` and deduplicated concurrent `useAuthStatus()` calls.
9. **P2-2 (`health/page.tsx`)** — **Fixed**: Reused `API_BASE` from `apps/web/lib/api.ts`.
10. **P2-3 (`apps/web/package.json`)** — **Fixed**: Added cross-platform `prebuild` cleanup of `.next`.
11. **P2-6 (repo cleanup)** — **Fixed**: Removed duplicate `DESIGN.md` and unused `apps/web/components.json`.
