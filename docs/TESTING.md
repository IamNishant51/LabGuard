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
- M7.3 alerts (`tests/test_alert_evaluator.py`, 15 tests; `tests/test_alerts.py`, 14 tests): pure `gt`/boundary/non-finite/null/unknown-operator semantics, consecutive-run counting with null and non-violation resets, presence age boundaries (never-seen/strict->/naive-UTC), heartbeat-driven lifecycle (false→none, <N→none, N→OPEN, sustain→same row, false→RESOLVED with NULL driver, re-breach→new row), null-break and reset sequences, rule relevance (lab-wide vs device-scoped vs other-metric vs disabled), ack/manual-resolve transitions and 409s, RBAC (viewer read-only, outsider masked, sweep scoping), list filters/pagination/`INVALID_FILTER`/malformed-UUID, presence sweep open/idempotency/recovery, heartbeat persistence with no alert-audit rows, and an alert-body secrecy scan. Verified live against PostgreSQL 16 (migration chain `0001`→`0004`, `alembic check` clean, partial-index dedup, sweep, audit actions).
- M7.4 incidents (`tests/test_incidents.py`, 26 tests): creation from one/multiple alerts, cross-lab/nonexistent/duplicate/already-attached rejection, empty-list 422, viewer 403 vs operator/admin 201, rollback with no incident and no audit rows, list/detail shapes, lab/state/severity/device filters, pagination, cross-lab masking, viewer reads, GETs writing no audit, ack/resolve transitions with 409s and actor/timestamp/notes persistence, lifecycle RBAC, attach with duplicate/cross-incident/cross-lab/resolved-target rejection, resolved alerts staying linked, and incident audit/secret-free body scans. Verified live against PostgreSQL 16 (chain `0001`→`0004`, `alembic check` clean, pair-constraint dedup, cross-lab isolation, lifecycle, audit rows, transactional rollback, tz-aware timestamps).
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

## M7.5 final QA closeout (2026-10-05, Windows localhost QA)

- QA environment: API on `http://localhost:8002` against the existing
  scratch SQLite QA database (QA Lab A/B, `qa-pc-01/02/03`, QA users,
  seeded alerts/incidents — reused, never recreated); frontend
  `next dev --port 3002` with `NEXT_PUBLIC_API_BASE=http://localhost:8002`;
  `CORS_ORIGINS` includes both `:3002` origins. No heartbeats were sent
  during final QA, so the existing alert dataset was not disturbed.
- Functional alerts/incidents QA: PASS — filters, combined filters,
  scoped counts, empty states, detail pages, ack/resolve lifecycles with
  double-transition 409s (`alert double-ack/resolve`, `incident
  double-ack/resolve`, duplicate attach, attach-to-resolved), single- and
  multi-alert incident creation, alert attachment, viewer browser RBAC,
  viewer direct-mutation 403s, cross-lab masking 404s, open-redirect
  protection. All verified live in the browser against the QA backend.
- Responsive QA: PASS — `/alerts`, `/alerts/[id]`, `/incidents`,
  `/incidents/[id]`, `/incidents/new` at 390px and 1440px with zero
  page-level overflow (`scrollWidth === innerWidth` at both widths).
  TopBar fix in `apps/web/app/globals.css` hides the username below
  640px while keeping Log out visible; desktop username stays visible.
- Keyboard QA: PASS — every control reachable and labelled (15 targets
  on `/incidents/new`, 20 on `/alerts`), visible focus outline, working
  skip link, no traps.
- Accessibility QA: PASS — visible focus, labelled native controls,
  skip link to `main#content`, state/severity as text (never color-only).
- API failure/recovery (verified this run): stopped only the QA backend
  (PID 13148, `:8002`; unrelated `:8000`/`:8001` untouched), reloaded
  `/alerts`, observed the safe error "Could not verify sign-in. The API
  is not reachable. Start the backend and reload." with no leakage in
  UI, console (only `ERR_CONNECTION_REFUSED`), or network. Restarted
  `:8002` (PID 27472) against the same QA database with `:3002` CORS;
  `GET /api/v1/health` 200 via curl and browser `fetch`, `/alerts`
  reloaded with the same session as QA Op A (staff) showing Lab A
  alerts (1 open, 3 resolved) and no CORS/connection errors.
- Security grep (verified this run, `apps/web`): no `localStorage` /
  `sessionStorage` use (one comment documents tokens never touch
  localStorage), no `Authorization`/`Bearer` headers (cookie session via
  `credentials: "include"`), no `dangerouslySetInnerHTML`, no
  `console.log`; `token`/`password`/`secret`/`hash` hits are only the
  login form field, the login POST body, fetch credential mode, and
  package-lock dependency names. No auth/session/agent token storage or
  exposure, no hashes, no unsafe HTML.
- Backend gates this run: `pytest tests/` 143 passed (1 pre-existing
  third-party starlette `BlockingPortal` deprecation warning);
  `ruff check .` clean; `mypy src` clean (19 files).
- Frontend gates this run (Node v24.18.0): `npm run lint` no warnings
  or errors; `npm run typecheck` clean; `npm run build` success with
  all M7.5 routes (`/alerts`, `/alerts/[id]`, `/incidents`,
  `/incidents/[id]`, `/incidents/new`). Only build note is the
  pre-existing autoprefixer `end` vs `flex-end` CSS warning. Node 22
  compatibility remains unverified in this environment.
- Known limitation: the backend correctly enforces lab-scoped
  membership roles, but the frontend's current `/me` representation
  exposes the global role rather than lab membership roles, so frontend
  mutation-control visibility cannot perfectly represent lab-level
  permissions in every situation. Backend RBAC intentionally unchanged.

## M7.6 alert-rule administration QA closeout (2026-10-05, Windows localhost QA)

- QA environment: API on `http://localhost:8002` against a fresh scratch
  SQLite QA database (migrations `0001`→`0004` applied via alembic; QA Lab
  A/B, `qa-pc-01/02/03`, QA Admin/Staff/Viewer seeded for this run — 27
  alert rules total: 3 named plus 24 `QA page rule NN` pagination seeds);
  frontend `next dev --port 3002` with
  `NEXT_PUBLIC_API_BASE=http://localhost:8002`; `CORS_ORIGINS` includes
  both `:3002` origins. Unrelated `:8000`/`:8001`/`:3000` untouched. No
  heartbeats were sent during QA, so no alert instances were generated.
- Scope: single `/alert-rules` admin page (no separate detail route — the
  list already shows every `AlertRuleOut` field, so a detail screen would
  be unneeded complexity). Uses only existing M7.2 operations: POST
  create, GET list (lab + enabled filters, 25/page), GET one, PATCH
  update/enable-toggle. No delete UI: the backend exposes no delete
  endpoint. Filters limited to lab and enabled state (the only filters
  the list API supports). Edit sends only changed fields; lab/metric/
  operator are shown as immutable; device scope is set-only (cannot be
  cleared back to whole-lab — stated in the edit panel).
- Functional QA: PASS — list renders exact backend fields with lab names
  and device-scope hostnames; lab filter offers only member labs;
  state filter (Disabled → 1 rule, singular "1 rule" count); enable
  toggle with success notice and list refresh re-applying the active
  filter; create validation error ("Choose a lab.", `role="alert"`)
  before any request; create success with new row in name order;
  edit prefilled panel with threshold-only PATCH (other values
  byte-identical after save); pagination with 27 rules ("Page 1 of 2",
  25 rows page 1, 2 rows page 2, filter preserved across pages, filter
  change resets to page 1, Previous/Next disabled at the ends).
- RBAC QA: PASS — viewer sees rules but gets no New rule button and no
  Actions column; viewer direct POST → 403 `FORBIDDEN` ("Only lab
  managers may perform this action."); cross-lab list filter → 404
  `LAB_NOT_FOUND` masking. Follows the existing `canMutate` pattern;
  backend remains authoritative; the M7.5 `/me` lab-membership
  limitation applies unchanged.
- Responsive QA: PASS — no page-level overflow at mobile width
  (`scrollWidth === innerWidth`) with the table scrolling inside its
  container, and none at 1440px (1425 ≤ 1440); TopBar mobile behavior
  unchanged; dark-scheme rendering verified incidentally.
- Keyboard QA: PASS — logical tab order through create-form inputs to
  filters, native focusable controls throughout, visible accent focus
  outline on `:focus-visible`, no traps.
- Security grep (this run, `apps/web/app/alert-rules`): no
  `localStorage`/`sessionStorage`, `token`, `secret`, `password`,
  `hash`, `innerHTML`, `Authorization`/`Bearer`, `eval`, or
  `console.log`. Cookie session via the shared `credentials: "include"`
  wrapper; server messages displayed verbatim (contract-safe strings).
- Backend gates this run: `pytest tests/` 143 passed (1 pre-existing
  third-party starlette `BlockingPortal` deprecation warning);
  `ruff check .` clean; `mypy src` clean (19 files). No backend files
  changed in M7.6.
- Frontend gates this run (Node v24.18.0, after the toggle/edit list-
  refresh fix): `npm run lint` no warnings or errors;
  `npm run typecheck` clean; `npm run build` success with `/alert-rules`
  (7.02 kB, 101 kB first load). Node 22 compatibility remains
  unverified in this environment.
- Known limitations: no rule deletion (no backend endpoint — do not add
  UI for it); device scope cannot be cleared back to whole-lab via PATCH
  (backend set-only semantics); 24 `QA page rule NN` seeds remain in the
  scratch QA database only (never in repo-tracked state); API
  outage-recovery was not re-run for this page (identical shared error
  path already verified in M7.5).

## M7.7 dashboard alert & incident summary QA closeout (2026-10-05, Windows localhost QA)

- Scope: frontend-only change to `apps/web/app/page.tsx` (no backend,
  migration, or dependency changes). The home `/` route is now an
  operational overview: lab selector, Alert summary (Open/Acknowledged/
  Resolved), Incident summary (Open/Acknowledged/Resolved), 5 newest
  alerts and 5 newest incidents with links to `/alerts/[id]` and
  `/incidents/[id]`, and quick actions (View all alerts/incidents,
  Create incident gated by the existing `canMutate`, device console,
  API health). Existing `api.ts` types/functions, `lifecycle.ts`
  labels/badges, and `globals.css` classes reused; no new endpoint.
- Data sources: existing `GET /api/v1/alerts` and
  `GET /api/v1/incidents` only (verified query params `lab_id`,
  `state`, `page`, `page_size`; newest-first server ordering).
- Count strategy: exact server-provided `total` per state via
  `page_size=1` (3 alert + 3 incident count requests); recents via a
  single bounded `page_size=5` fetch each. 9 bounded requests total
  (1 labs + 8 alert/incident), issued in parallel inside one 30 s
  refresh cycle with abort guards and busy protection; no unbounded
  fetch, no N+1, no rule/device name resolution (recent alerts show
  short rule ids only — deliberate simplification).
- QA environment: API on `http://localhost:8002` against a scratch
  file-SQLite QA database (QA Lab A, `qa-pc-01`, QA Admin/Staff/Viewer,
  3 alert rules, 3 alerts open/acknowledged/resolved 1/1/1, 3 incidents
  open/acknowledged/resolved 1/1/1 — scratch only, since deleted);
  frontend `next dev --port 3003` with
  `NEXT_PUBLIC_API_BASE=http://localhost:8002`. Unrelated
  `:8000`/`:8001`/`:3000` untouched (`:8000` confirmed still 200
  after QA). No heartbeats were sent during QA.
- Functional QA: PASS — staff dashboard shows 1/1/1 alert and incident
  counts exactly matching direct API `total` values; recent alert ids
  and incident titles/states/alert_counts match API order; alert link
  opens the correct detail (Open Critical, QA rule 1, triggered 95);
  lab filter re-scopes counts (QA Lab A keeps 1/1/1); View-all links
  work; `/devices` telemetry console unaffected.
- RBAC QA: PASS — viewer dashboard loads the same permitted 1/1/1 data
  with NO "Create incident" link (staff/admin snapshots show it);
  viewer direct `POST /api/v1/incidents` with a valid lab and alert id
  returns 403 `FORBIDDEN` ("Only lab operators may perform this
  action."). Follows the existing `canMutate` pattern; backend remains
  authoritative; the M7.5 `/me` lab-membership limitation applies
  unchanged.
- API failure/recovery (verified this run): stopped only `:8002`,
  reloaded `/`, observed the safe auth-gate error "Could not verify
  sign-in. The API is not reachable. Start the backend and reload."
  with no stack trace, SQL, paths, credentials, or tokens in UI or
  console (only `ERR_CONNECTION_REFUSED` plus the pre-existing React
  DevTools hint). Restarted `:8002` against the same QA database;
  dashboard recovered 1/1/1 counts and recents with the same session
  and no persistent error.
- Empty-state QA (verified this run): created scratch-only "QA Lab
  Empty" via admin API (deleted with the QA database afterwards);
  selecting it shows exact texts "No alerts in this scope." and "No
  incidents in this scope." with 0/0/0 counts, no errors, navigation
  intact. Primary QA dataset was never destroyed.
- Responsive QA: PASS — no page-level overflow at mobile width
  (`scrollWidth` 487 <= viewport 502; tables scroll inside
  `.table-wrap`) and none at 1440px (1427 <= 1442); TopBar mobile
  behavior unchanged.
- Keyboard/accessibility QA: PASS (sampled) — skip link first in tab
  order, native select/links/buttons throughout, visible
  `:focus-visible` outline, state/severity as text badges (never
  color-only), `role="alert"` error boxes, semantic h1/h2; no traps
  observed.
- Security grep (this run, new page): no `localStorage` /
  `sessionStorage`, `Authorization`/`Bearer`, `dangerouslySetInnerHTML`,
  `eval`, `console.log` in `apps/web/app/page.tsx`; cookie session via
  the shared `credentials: "include"` wrapper; server messages shown
  verbatim (contract-safe strings).
- Backend gates (final state): `pytest tests/` 143 passed (1
  pre-existing third-party starlette `BlockingPortal` deprecation
  warning); `ruff check .` clean; `mypy src` clean (19 files). No
  backend files changed in M7.7.
- Frontend gates (final state, Node v24.18.0): `npm run lint` no
  warnings or errors; `npm run typecheck` clean; `npm run build`
  success with `/` (4.13 kB, 98.9 kB first load). Node 22
  compatibility remains unverified in this environment.
- Cleanup: QA processes `:8002`/`:3003` stopped and confirmed down;
  scratch database, seed script, QA logs, and cookies deleted.
- Known limitations: recent alerts show short rule ids (no rule-name
  lookup — avoids N+1); dashboard refresh is fixed 30 s like the other
  M7 pages; Node 22 and physical Windows/Ubuntu pilots remain
  environmental items as in M6/M7.5/M7.6.

## M8 incidents, reports, and summary QA closeout (2026-10-13, Windows localhost QA)

- Scope: `PATCH /api/v1/incidents/{id}` (M8.1), `GET /api/v1/reports/incidents.csv`
  (M8.2), `GET /api/v1/dashboard/summary` (M8.3), plus frontend wiring: overview
  uses one summary request (3 requests/cycle instead of 9) with a device-presence
  row, incident edit panel on `/incidents/[id]`, new `/reports` export page with
  filters and match count, TopBar Reports link. No migration, no new dependency.
- Backend gates: `pytest tests/` 157 passed (1 pre-existing third-party starlette
  `BlockingPortal` deprecation warning); `ruff check .` clean; `mypy src` clean
  (21 files). New: `test_incident_update.py` (7), `test_reports_csv.py` (4),
  `test_dashboard_summary.py` (3) — update/no-op/no-audit/422/RBAC/masking,
  CSV escaping incl. tab/space/NBSP-padded and `|`/`%` leaders plus per-line
  guards, description clear-to-NULL via field presence, presence buckets, state
  counts, scoping, no-audit reads.
- Frontend gates (Node v24.18.0): `npm run lint` clean; `npm run typecheck`
  clean; `npm run build` success with `/reports` and all prior routes. Node 22
  compatibility remains unverified in this environment.
- Live browser QA (subagent, scratch SQLite API + `next dev`, seeded lab/device/
  rules/alerts/incidents, own ports, repo untouched, cleaned up after): overview
  counts equal API totals, lab filter re-scopes, incident edit persists across
  reload with blank-title validation and cancel, `/reports` match counts and CSV
  download (header + filtered rows) correct, API-down safe error with recovery,
  responsive/keyboard PASS except one defect below (fixed, re-verified after).
- Defect found and fixed: 390px page-level horizontal overflow (102px) from the
  TopBar (`height: 60px` flex with six links, no wrap). Fix in
  `apps/web/app/globals.css`: `min-height` instead of fixed height, nav scrolls
  horizontally (`overflow-x: auto`, links `nowrap`), user block `flex-shrink: 0`.
- Security review (subagent, static): ship-blocker CSV guard bypass fixed
  (whitespace/control/NBSP/ZWNBSP-insensitive per-line guard, `|`/`%` added);
  export streams per-row under the 5000 cap (no in-memory full assembly);
  PATCH field-presence null semantics fixed; auth/IDOR/mass-assignment/secrets/
  XSS/SQL-injection checked with no further findings. Accepted risks: pilot HTTP
  keeps `Secure=False` until M9 TLS (Finding 3); export has no rate limit yet —
  heartbeat/export throttling is M9 work (Finding 2 remainder).
- Known limitations: recent alerts show short rule ids (no rule-name lookup);
  dashboard refresh fixed 30 s; no rule deletion (no backend endpoint); Node 22
  and physical Windows/Ubuntu pilots remain environmental items as in M6/M7.

## UI redesign ("duty logbook") QA closeout (2026-10-13, Windows localhost QA)

- Scope: full hand-rolled-CSS redesign, no new dependencies. `globals.css`
  token/layout rewrite (ink bar, tinted stamp badges with text glyphs, summary
  cue stripes, ledger tables with 3px status spine, `.panel` forms/results,
  1200px max width, mono IDs, blue focus, reduced-motion guard); two-tier top
  bar (4 primary links + zero-JS `<details>` More menu under 700px,
  underline-active links); `rowSpine()` table cues; mono `.crumb`
  breadcrumbs; login card; health panel with Reachable stamp + Retry;
  reports primary download button. No logic changes; `docs/UI_UX.md` updated.
- Live browser QA (subagent, scratch SQLite API + `next dev`, seeded
  lab/devices/rules/alerts/incident, own ports, cleaned up after): 390px and
  1440px zero page-level overflow with internal table/nav scrolling, More menu
  open/navigate, full keyboard tab order with visible focus and no traps,
  presence/summary/edit/reports/health/API-down flows all PASS, no secrets or
  stack traces in any state.
- Defects found by QA and fixed: (1) spine invisible — `border-left-style`
  was never set, only width/color; (2) home recent tables had no spine
  classes; (3) devices summary lacked cue stripes. All three re-probed PASS
  with computed-style evidence (3px solid cue colors per state, mono
  breadcrumbs on all four detail/new routes, cue stripes differing from
  neutral). Mapping refined after the probe: open alerts/incidents read bad
  (unhandled), acknowledged/stale warn, resolved/online ok.
- Frontend gates (Node v24.18.0): `npm run lint` clean; `npm run typecheck`
  clean; `npm run build` success (13 routes). Node 22 compatibility remains
  unverified in this environment.
- Known limitations: badge `::before` glyphs may be voiced by screen readers
  (labels stay intact); dark-mode values reasoned from tokens, probed in
  light mode only; no frontend test framework (browser subagent is the UI
  test layer).

## M9 administration, audit, and hardening QA closeout (2026-11-19/20, Windows localhost QA)

- Scope: `POST/GET/PATCH /api/v1/users`, `GET /api/v1/audit-logs`,
  `GET /api/v1/labs/{lab_id}/members`, `lab.created` plus
  `lab_member.added|updated|removed` audit actions, CORS `DELETE`, env-driven
  `Secure` cookie (`LABGUARD_COOKIE_SECURE`), and the screens that use them:
  `/admin` (accounts, labs, members, audit viewer), device registration on
  `/devices`, enrollment token / revoke / deactivate on `/devices/[id]`,
  conditional Admin nav entry, login cookie-rejection message. No migration,
  no new dependency.
- Backend gates: `pytest` 182 passed (1 pre-existing third-party starlette
  `BlockingPortal` deprecation warning); `ruff check .` clean; `mypy src` clean
  (24 files). New: `test_users.py` (10), `test_audit_logs.py` (3),
  `test_cors.py::test_preflight_allows_member_delete`,
  `test_auth.py::test_cookie_secure_follows_env`, plus lab/membership audit
  cases in `test_labs.py` (list roster, membership audit, lab creation audit).
  Cover: create/list/filter/patch, duplicate email, invalid role/short
  password, self-lockout guard, password reset revoking sessions, deactivated
  login block, admin-only reads (401/403), audit pagination/filters and
  secret-free metadata, roster visibility 404-masking.
- Agent gates: `pytest` 82 passed in `agent/.venv`; `ruff`/`mypy src` clean via
  the API venv (the agent venv ships runtime deps only).
- Frontend gates (Node v24.18.0): `npm run lint` clean; `npm run typecheck`
  clean; `npm run build` success with `/admin`, `/dashboard`, `/reports`, and
  all prior routes. Node 22 compatibility remains unverified.
- Live browser QA (Chrome DevTools, scratch SQLite API + `next dev` on
  `127.0.0.1:8011`/`:3011`, real form login, repo untouched): login persists
  across reload when app and API share the hostname; `/admin` renders accounts,
  labs and a 22-row audit table with local timestamps; create account,
  duplicate-email 409 message, filter/clear, edit-persist-after-reload,
  deactivate/reactivate, disabled self-deactivate, create/rename lab, add
  member, role change (upsert, no duplicate), Remove (204 + "Member removed."),
  audit action filter (`lab_member.removed` → 3 rows), device registration,
  token issue (shown once, new token on re-issue), revoke, deactivate; staff
  account sees no Admin link, `/admin` notice, and a readable 403 on device
  registration. 390px: `scrollWidth == clientWidth` (no page overflow), tables
  scroll inside `.table-wrap`.
- Defects found by QA and fixed: (1) CORS allowed methods omitted `DELETE`, so
  the member Remove button failed preflight — now includes `DELETE` with a
  regression test; (2) lab creation wrote no audit row — `lab.created` added,
  with a test; (3) a login that returned 200 but lost the `SameSite=Lax`
  cookie (app and API on different hostnames) bounced silently — the login
  screen now reports the host mismatch. Also: membership changes were
  unaudited; they now write `lab_member.*` rows.
- Known limitations: the admin account list loads the first 100 accounts and
  says so; browser QA used SQLite, so PostgreSQL-specific behaviour still
  relies on the migration tests; Node 22 and physical Windows/Ubuntu pilots
  remain environmental items.

## Cross-platform test matrix (added)
Run integration checks on actual Windows 10/11 x64 and supported Ubuntu LTS x64 targets. Record exact edition/release/build and outcome. Test Windows drive-letter volumes and Linux mount points/pseudo-filesystems. If dual boot uses one registered device record, reboot between OSes and verify that each heartbeat reports the currently running OS. Test Ethernet/LAN reachability from a lab PC, firewall rules, service startup after reboot, token revocation, and recovery after network/server outages. Mocks alone do not prove OS compatibility.

## Launch and load checks (2026-12-28, Windows 11, one laptop)
- `start-lan.bat` flow driven in Chromium over the LAN address with the packaged agent: 47 of 47 checks passed (sign-in, roles, labs, computers, keys, all four rule types, alerts, incidents, CSV, offline and recovery, revocation).
- 60 simulated PCs checking in at once, 6 rounds, on SQLite: 360 of 360 accepted, slowest 1.8 s.
- Not covered: physical lab PCs, the college network, Ubuntu.
