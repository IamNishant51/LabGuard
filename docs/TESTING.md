# Testing strategy

## Layers
- Backend unit tests: status calculation, threshold logic, validation, incident transitions.
- API integration tests: database-backed routes, authentication, authorization, migrations.
- Agent tests: metric mapping, configuration, transport, retries, secret redaction.
- Frontend tests: components, forms, status states, filters.
- E2E smoke: login → create lab/device → enroll agent → heartbeat → dashboard → alert → incident resolution.
- M6 verified instead (alerts/incidents do not exist yet): bootstrap → login (cookie) → lab → device → enrollment token → 3 heartbeats → devices list → metrics history pages via `next_cursor` → masked 404 → unauthenticated 401 → invalid range 422, all live against PostgreSQL 16 with migrations `0001`→`0003` applied and `alembic check` clean; history query plan confirmed as `Index Scan Backward using ix_metrics_device_recorded`.
- Manual pilot: network loss, stopped agent, server restart, credential revocation.

## Backend cases
- Missing, malformed, revoked, and valid agent credentials.
- Credential for device A cannot submit for device B.
- Percentages outside 0–100 and negative bytes rejected.
- Server time controls `last_seen_at`.
- Never-seen device is not online.
- Status boundaries tested exactly.
- Repeated heartbeat does not create duplicate active alerts.
- Role and cross-lab access denied as expected.
- Pagination bounds enforced.
- M6 history: bounded start/end (default 24h, max 7d), page-size bounds, keyset cursor follow-up with stable `(recorded_at DESC, id DESC)` order, volume eager loading, equal-timestamp tie-break, lab-masked 404s, and a response-shape secrecy scan.
- CSV handles commas, quotes, newlines, and formula-leading cells safely.

## Agent cases
Missing config; successful report; timeout; DNS/TLS error; 401/403; 429; 5xx; bounded backoff; inaccessible disk; shutdown; no secrets in logs; no remote command execution.

## Frontend cases
Loading, empty, error, populated, filtered-empty; useful API errors; search/filter composition; stale response handling; duplicate submit prevention; keyboard navigation; role-restricted navigation.
M6 note: no frontend test framework is installed and none was added — UI states are verified by `npm run lint`, `npm run typecheck`, `npm run build`, plus a live smoke (login → devices list → metrics history against PostgreSQL 16). Interactive browser testing (click-through, keyboard-only flow, 390px layout) remains a pilot task.

## Initial performance targets to measure, not promise
- Dashboard summary p95 below 500 ms on a documented pilot dataset/hardware.
- Paginated device list p95 below 500 ms.
- UI update within one polling interval plus request latency.
- Heartbeat normally completes within 3 seconds on the lab network.
Record hardware, data size, test command, and results. Do not claim targets met without measurements.

## Test data
Use synthetic names such as `DEMO-PC-001`. Clearly label seeded demo data. Never mix fake metrics into a real pilot without a visible demo-mode indicator.

## M6 final QA closeout (2026-10-04, Windows localhost QA)

- CORS defect and fix: the API previously did not restrict browser origins for
  credentialed dashboard calls. Fixed in `services/api/src/labguard_api/main.py`
  via `cors_origins()` (env `CORS_ORIGINS`, default
  `http://localhost:3000,http://127.0.0.1:3000`), `allow_credentials=True`,
  methods `GET/POST/PATCH/OPTIONS`, `max_age=600`; `*` is never used with
  credentials. Regression tests in `services/api/tests/test_cors.py` (3 tests):
  preflight allows a configured origin with credentials, preflight emits no
  allow-origin for an unknown origin, actual responses carry the allowed origin.
- Skip-link accessibility fix: `apps/web/app/layout.tsx` renders a "Skip to
  content" link targeting `<main id="content">`, styled in `globals.css`.
- Volume selector keyboard test: the disk-volume dropdown on the device detail
  page is a native `<select>` and passes keyboard interaction.
- Polling/focus investigation: non-reproducible; no polling change required.
- 390px responsive defect and CSS fix: `.topbar-user { min-width: 0; }` plus
  user-name truncation. Re-measured: no page-level overflow at 390px or
  desktop 1440px.
- Logout/API 401: logout revokes the session and post-logout API calls return
  401 as expected.
- Open-redirect probe (verified this run): opened
  `/login?next=//evil.example`, authenticated with the synthetic QA admin, and
  the browser landed on `http://localhost:3000/devices` (origin
  `http://localhost:3000`). It never navigated to `evil.example` or any
  external origin. Guard in `apps/web/app/login/page.tsx` only follows `next`
  when it starts with `/` but not `//`, else falls back to `/devices`.
  No guard rewrite was needed.
- API failure/recovery (verified this run, isolated `labguard_qa` database):
  identified the QA API as PID 15724
  (`python -m uvicorn labguard_api.main:app --host 127.0.0.1 --port 8000`),
  stopped only that process (port 8000 down, Next.js on 3000 unaffected),
  reloaded `/devices`, and observed the safe error state "Could not verify
  sign-in. The API is not reachable. Start the backend and reload." with no
  stack trace, SQL, paths, passwords, or tokens in UI, console (only
  `ERR_CONNECTION_REFUSED` plus pre-existing React/autoprefixer notes), or
  network (failed `GET /api/v1/auth/me`, no response body). Restarted with the
  project uvicorn command; `/api/v1/health` returned 200 and the dashboard
  reloaded 33 devices with the same session.
- Error secrecy (verified this run): no passwords, session tokens, agent
  tokens, SQL statements, Python tracebacks, filesystem internals, database
  credentials, or backend implementation details in any visible error state or
  failure-mode response. Nothing to fix.
- Frontend gates verified under Node v24.18.0. Node 22.x remains unavailable
  in this environment, so Node 22 compatibility is unverified.
- Performance smoke baseline (this run, isolated `labguard_qa`):

  > Synthetic QA smoke baseline, not production performance validation.

  - Dataset: 33 devices, 2 labs; `demo-pc-01` (Windows, QA Lab A) with 12
    metric samples in the 24 h window (16 metrics / 17 volume rows total).
  - `GET /api/v1/devices?page=1&page_size=25` (dashboard table page): n=51,
    median 13.12 ms, p95 20.8 ms.
  - `GET /api/v1/devices?page=1&page_size=100` (presence-summary fetch):
    n=51, median 13.56 ms, p95 23.25 ms.
  - `GET /api/v1/devices/{demo-pc-01}/metrics?limit=200` (24 h default
    window): n=51, median 17.26 ms, p95 31.29 ms.
  - Environment: Windows localhost; API (uvicorn), PostgreSQL 16 (Docker),
    and Next.js all on the same machine; authenticated session-cookie reads.
- Windows pilot: not executed (no authorized physical test machine).
  Procedure prepared in `docs/PILOT_WINDOWS.md`.
- Ubuntu pilot: not executed (no authorized physical test machine).
  Procedure prepared in `docs/PILOT_UBUNTU.md`.
- Backend gates this run: `pytest tests/` 79 passed, 1 pre-existing
  third-party warning (starlette `BlockingPortal` deprecation); `ruff check .`
  clean; `mypy src` clean (14 files).
- Remaining limitations: Node 22 verification, physical Windows/Ubuntu pilot
  testing, and production-scale performance validation are environmental items
  still outstanding; the M6 dashboard caps (2000-device summary, 5x500 history
  rows, client-side status filter) and no-frontend-test-framework status are
  unchanged.

## Cross-platform test matrix (added)
Run integration checks on actual Windows 10/11 x64 and supported Ubuntu LTS x64 targets. Record exact edition/release/build and outcome. Test Windows drive-letter volumes and Linux mount points/pseudo-filesystems. If dual boot uses one registered device record, reboot between OSes and verify that each heartbeat reports the currently running OS. Test Ethernet/LAN reachability from a lab PC, firewall rules, service startup after reboot, token revocation, and recovery after network/server outages. Mocks alone do not prove OS compatibility.
