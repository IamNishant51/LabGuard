# Architecture decision log

Record date, context, decision, and consequences for new decisions.

## ADR-001 — Per-device Python agent
**Status:** Proposed. Each authorized PC runs a read-only agent and sends outbound telemetry. This enables CPU/RAM/disk metrics but requires installation approval, unique credentials, packaging, and uninstall documentation.

## ADR-002 — FastAPI
**Status:** Proposed. Python REST API with typed schemas. Web and API are separately deployable.

## ADR-003 — PostgreSQL
**Status:** Proposed. Relational records, constraints, transactions, and reports fit the domain. Schema changes require migrations.

## ADR-004 — Polling first
**Status:** Proposed. Start with dashboard polling because it is simpler and likely sufficient for a small lab. Reassess only after measuring need.

## ADR-005 — No remote control
**Status:** Fixed boundary. No remote shell, arbitrary commands, shutdown, or autonomous repair.

## ADR-006 — M1 pinned toolchain and scaffold
**Status:** Accepted (M1). Node.js 22 LTS, Python 3.12, PostgreSQL 16, Next.js 14 + TypeScript strict, FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2. Consequences: CI pins these versions; the ambient machine runtimes (Node 24, Python 3.14) must not be used as project targets; Python version split on dev machines is resolved by `requires-python ==3.12.*` and venvs per package.

## ADR-007 — M2 authentication, sessions, RBAC, and admin bootstrap
**Status:** Accepted (M2). Implemented in `services/api` (`security.py`, `routers/auth.py`, `deps.py`, `routers/labs.py`), migrated by `0001_m2_core`, tested on SQLite (35 tests) and verified live against PostgreSQL 16.
- Passwords: bcrypt cost 12 (`BCRYPT_ROUNDS=12`). Passwords over 72 bytes are rejected with 422, never truncated. Verification failures return a uniform 401 that reveals nothing about which check failed.
- Sessions: 256-bit opaque tokens (`secrets.token_urlsafe(32)`); only the SHA-256 hex digest is stored (`user_sessions.token_hash`). Sessions expire after 12 hours (`SESSION_TTL`) and are revoked by setting `revoked_at` on logout. Every request re-checks revocation, expiry, and that the user still exists and is active.
- Transport: browser cookie `labguard_session` with `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure=False`; API clients may send the same token as `Authorization: Bearer`. `Secure` stays off only until TLS is configured (M9); `SameSite=Lax` is the current and only CSRF baseline — there are no CSRF tokens or Origin checks.
- Login throttling: max 20 attempts per 60 seconds per client IP, counted for every login POST (success or failure); excess returns 429 `RATE_LIMITED`. The buckets are per-process and in-memory, so they are not shared across multiple API workers.
- RBAC: global roles `admin`/`staff`/`viewer`. Lab creation is global-admin-only. Other users see only active labs they belong to; anything else (missing, inactive, or non-member lab, including on manager-only membership endpoints) returns 404 `LAB_NOT_FOUND` so membership cannot be probed. Lab managers are global admins or members with the lab `admin` role; members without it get 403 on management actions.
- Deactivation: `users.is_active=false` blocks login and invalidates existing sessions through the per-request active-account check. Session rows are not proactively marked revoked.
- Bootstrap: `POST /api/v1/auth/bootstrap` creates the first global admin (role forced to `admin`) only when zero users exist; afterwards it returns 403 `BOOTSTRAP_CLOSED`. The count-then-insert race is closed on PostgreSQL with a transaction-scoped advisory lock (`pg_advisory_xact_lock`), applied only when the session dialect is PostgreSQL; on other databases the check-then-insert runs without the lock.
- Consequences: single-process deployment assumption for throttling; TLS (M9) required before `Secure` can be enabled; no user self-registration or admin user-management endpoints in M2.

## ADR-008 — M3 device identity, lab-scoped management, and write-only audit log
**Status:** Accepted (M3). Implemented in `services/api` (`routers/devices.py`, `audit.py`, `schemas.py` device models, `deps.py:get_visible_device`, `errors.py:device_not_found`), migrated by `0002_m3_audit_logs` (adds `audit_logs` only; the `devices` table from M2 needed no schema change), tested with 12 device tests plus a migration upgrade/downgrade test, and verified live against PostgreSQL 16.
- Write roles and lab scoping: device reads follow M2 lab visibility (global admin sees all active-lab devices; other users only devices in active labs they belong to). Device writes (register, patch) require lab managers — global admins or members holding the lab `admin` role; members without that role get 403. Callers without any membership get the same 404 as for a missing lab/device, so neither lab membership nor device IDs can be probed. A `lab_id` list filter pointing at an invisible lab returns 404, never an empty list.
- Hostname normalization and uniqueness: device identity is the (`lab_id`, `hostname`) pair with a database unique constraint. Hostnames are stored stripped and lowercased and must match `[a-z0-9][a-z0-9._-]*` (max 255 chars), so `SMOKE-PC-01` and `smoke-pc-01` collide with 409 `DEVICE_EXISTS` while the same hostname in another lab is a different device. A lost concurrent-registration race also reports 409 instead of failing or duplicating, via the `IntegrityError` handler. List search `q` is a case-insensitive substring match on hostname only (LIKE-escaped), ordered by hostname then id.
- Identity immutability: `lab_id` and `hostname` have no representation in the PATCH schema, so they cannot be changed after registration; unknown fields are ignored by Pydantic defaults, never applied. Only `display_name`, `platform`, `agent_version`, and `is_active` are patchable. Deactivation is the delete path (no device delete endpoint); deactivated devices stay visible to authorized callers so managers can re-enable them.
- Audit scope and transactions: `audit_logs` records `device.registered`, `device.updated`, `device.deactivated`, and `device.reactivated` with the acting user, entity type/id, and metadata limited to `hostname`, `lab_id`, `is_active`, `changed`, and the registration-supplied device fields — never credentials or secrets. Rows are flushed in the same transaction as the device change (failed requests leave no stray rows); no-op patches write no row. There is no audit-read endpoint in M3.
- No device credentials in M3: the router never issues, accepts, or returns per-device secrets; `last_seen_at` stays null until the M4 heartbeat. Enrollment tokens, credential revocation, and heartbeat auth are explicitly deferred to M4.
- Consequences: device administration is available to lab managers through the API with a tamper-evident lifecycle trail, but agents cannot yet enroll and no telemetry flows; the dashboard has no device UI until M6.

## ADR-009 — M4 device enrollment, agent authentication, and heartbeat ingestion
**Status:** Accepted (M4). Implemented in `services/api` (`routers/devices.py` enrollment/revocation, `routers/agent.py` heartbeat, `deps.py:get_current_device`, `security.py:device-token` helpers, `errors.py:device_unauthenticated`, `audit.py` credential events), migrated by `0003_m4_enrollment_heartbeat` (adds `agent_credentials`, `metrics`, `metric_volumes`; `0001`/`0002` untouched), tested with enrollment/heartbeat tests plus a migration upgrade/downgrade test, and verified live against PostgreSQL 16.
- Reusable bearer credentials, not single-use enrollment tokens: an issued credential works for heartbeats until revoked, even if more credentials are issued later for the same device. Rotation is revoke-then-issue.
- Raw credential shown once: the issuance response returns the opaque token exactly once; only its SHA-256 hex digest is stored (`token_hash`, unique). Raw tokens never appear in storage, logs, audit rows, or later responses. A hash collision reports `503 TOKEN_COLLISION` and the client retries.
- No enforced expiry: `expires_at` exists but stays NULL until an expiration policy is defined; revocation is the only lifecycle mechanism.
- Multiple active credentials allowed: several credentials may be live per device; revoke-agent revokes all applicable active credentials at once and is idempotent (zero-revoke writes no audit row, mirroring the M3 no-op-patch rule).
- Credential-bound heartbeat identity: the heartbeat device comes from the authenticated credential's `device_id`; body identity fields are accepted but ignored and cannot override it. Each accepted heartbeat writes one `metrics` row plus `metric_volumes` rows, stamps `recorded_at`/`last_seen_at`/`last_used_at` from the server clock, and refreshes reported platform/agent version, all in one transaction.
- Uniform 401: missing, unknown, revoked, or expired tokens, and credentials bound to deactivated devices or inactive labs, all return the same `401 UNAUTHENTICATED` (`Invalid or revoked device credential.`).
- Heartbeats write no audit rows; enrollment and revocation write `device.enrollment_issued` / `device.credential_revoked` rows (metadata limited to `hostname`, `lab_id`, `credential_id`) in the same transaction as the change.
- Heartbeat rate limiting is deferred to M9.
- Consequences: agents can now enroll and submit telemetry, but there is still no telemetry-history endpoint, dashboard, alerts, or incidents (M6/M7); per the dual-boot note, each heartbeat reports the currently running OS, so stored platform/version tracks the latest reporter.

## ADR-010 — M6 metric history, presence thresholds, and dashboard without new dependencies
**Status:** Accepted (M6). Implemented in `services/api` (`routers/devices.py` history endpoint, `schemas.py` dashboard read models; `0001`/`0002`/`0003` untouched, no new migration) and `apps/web` (`lib/api.ts`, `lib/status.ts`, `/login`, `/devices`, `/devices/[id]`, hand-rolled SVG charts), tested with 14 history tests plus a full-suite regression, and verified live against PostgreSQL 16.
- Proposed presence thresholds (display only, computed from server-recorded `last_seen_at`, not browser fetch time): `never_seen` when no heartbeat exists; `online` when age ≤ 120s; `stale` when 120s < age ≤ 600s; `offline` when age > 600s. Boundaries are inclusive on the fresher side so every age maps to exactly one status; the rule is a pure function for deterministic testing. These are proposed application thresholds, not measurements of agent health, and the backend computes no status — it only serves timestamps.
- Keyset pagination with stable ordering (`recorded_at` DESC, `id` DESC): newly arriving heartbeats never shift or duplicate pages, unlike offset paging. Window (default 24h, max 7d) and page size (default 200, max 500) are bounded server-side; every bound violation is a contract-shaped 422.
- Reused index, no migration: the `(device_id, recorded_at)` index from `0003` serves the history range scan — confirmed with `EXPLAIN` on PostgreSQL 16 (`Index Scan Backward using ix_metrics_device_recorded`). Released migrations stay untouched.
- SVG charts, no new dependencies: CPU/memory/volume history renders with hand-rolled SVG (no chart library, no Tailwind/Shadcn/Lucide — the M1 shell has none installed). Null samples break the line instead of plotting as zero; charts carry text summaries for assistive tech; ranges are 1h/6h/24h/7d with keyset follow-up capped at 5×500 rows and a visible truncation note.
- Inventory-count limitation: the API exposes no device counts endpoint, and fetching an unbounded inventory just for totals is rejected. The overview computes presence counts from a bounded client inventory (pages of 100, capped at 2000 devices, same lab/active scope) and says so in the UI when the cap binds; status filtering runs over that loaded inventory while other filters stay server-side. A server-side counts endpoint is the future fix if fleets outgrow the cap.
- Consequences: the dashboard is read-only (no remote control, alerts, or incidents — still M7+); 30s polling with abort/cleanup and stale-response guards; history responses exclude all secrets by construction (dashboard-only schemas).

## ADR-011 — M7.3 alert evaluation, lifecycle, and presence sweep
**Status:** Accepted (M7.3). Implemented in `services/api` (`services/alert_evaluator.py`, `routers/alerts.py`, `routers/agent.py` heartbeat hook; no schema change, no new migration), tested with 29 evaluator/lifecycle/API/presence tests, and verified live against PostgreSQL 16.
- Single operator: the M7 schema defines only `gt`, so evaluation implements only `value > threshold` (strict, no epsilon); any other operator raises instead of silently evaluating. Missing (NULL) and non-finite values never breach and break a consecutive run — they are not counted as zero. `consecutive_samples = N` requires the N newest samples to all breach; evaluation reads at most N (≤ 10) rows via the `(device_id, recorded_at)` index.
- Heartbeat integration: evaluation runs in the heartbeat transaction after the metric row is flushed, so alert state commits exactly with the telemetry it was computed from. Only rules watching that device (lab-wide or device-scoped), enabled, and telemetry-typed are evaluated; heartbeats also recover that device's presence alerts. Bounded indexed reads, no audit rows, agent auth and persistence unchanged.
- Dedup: application logic reuses the single active alert, but correctness rests on the partial unique index `uq_alerts_rule_device_active`; a lost insert race rolls back to a savepoint and returns the winner instead of failing the heartbeat. Sustained breach keeps one OPEN row; recovery resolves it; a later breach opens a new row (resolved rows are never reused). `triggered_value` records what fired and is never rewritten by recovery.
- Resolve driver: automatic recovery sets `resolved_by` NULL; `POST /alerts/{id}/resolve` stamps the acting operator — the driver stays distinguishable. Only `OPEN → ACKNOWLEDGED` and `OPEN/ACKNOWLEDGED → RESOLVED` exist; anything else is 409 `INVALID_STATE_TRANSITION`. Acknowledge records user + timestamp; acknowledged alerts still auto-resolve on recovery.
- Presence: rules compare heartbeat age against the rule's own `threshold` seconds (strict `>`; naive timestamps read as UTC for the SQLite backend). Never-seen devices count as breached with no triggering value (an enrolled-but-silent PC is what presence rules watch for); this is a chosen interpretation, documented here because the PRD does not specify it. Display categories (ADR-010 online/stale/offline) are separate and unused by evaluation.
- Presence sweep: `POST /api/v1/alerts/presence-sweep` (lab-scoped: operator; unscoped: global admin) evaluates active devices in active labs, bounded to 2000 devices per run, and returns counts only. It is the one documented presence mechanism — no scheduler, queue, or background loop was added; a future scheduler can call this endpoint.
- Audit: only human acknowledge/resolve write rows (`alert.acknowledged`, `alert.resolved` with allow-listed ids/state). Automatic open/resolve transitions write none, so heartbeats and sweeps cannot flood the log.
- Consequences: telemetry and presence alerting work end-to-end through heartbeats plus an operator-invoked sweep; incidents, alert-rule/alerts UI, and dashboard counters remain later M7 stages.

## ADR-012 — M7.4 incident management on the M7.1 schema
**Status:** Accepted (M7.4). Implemented in `services/api` (`routers/incidents.py` plus `alert_ids` on `IncidentIn` and `IncidentDetailOut` in `schemas.py`; M7.1 model, M7.3 evaluator, and migration `0004` untouched), tested with 26 incident tests, and verified live against PostgreSQL 16.
- No new model, no new relationship, no new migration: `Incident`/`IncidentAlert` plus `ix_incidents_lab_state`, `ix_incident_alerts_alert`, and `uq_incident_alerts_pair` already cover creation, listing, detail, attachment, and dedup. `alembic check` reports no new operations.
- Lifecycle reuses the shared `alert_state` enum: `OPEN → ACKNOWLEDGED → RESOLVED`, with direct `OPEN → RESOLVED` allowed (mirrors alert resolve). Anything else is 409 `INVALID_STATE_TRANSITION`, including re-acknowledge and re-resolve. Manual resolve always stamps the operator and optional notes; no automatic incident mechanism exists or was invented.
- Creation (`POST /incidents`, 1–100 alert ids) is one request transaction: incident row, link rows, and audit rows commit together or roll back together. Every alert must exist in the incident's lab or creation fails with masked `ALERT_NOT_FOUND` before any write.
- Attachment exclusivity is a service-layer rule, not a schema constraint (the PRD does not define multi-incident attachment, so the schema permits it but the API refuses it): an alert linked to another open/acknowledged incident cannot be attached elsewhere (`ALERT_ALREADY_ATTACHED` 409); attachment to the same incident is likewise 409, backed by `uq_incident_alerts_pair` with a savepoint-translated `IntegrityError` so races cannot 500. Resolved incidents keep their history — alert auto-resolution never deletes links — but accept no new attachments. Endpoints that take effect on resolved incidents answer 409, not silent success.
- Severity is an explicit staff-supplied field on the `Incident` row (validated against the shared `Severity` enum), not derived from alerts — the PRD defines no derivation, so none was invented.
- Reads mirror `/alerts`: member-visible list (lab/device/state/severity filters, offset pages newest-first, counts via one `GROUP BY`) and detail (incident fields plus attached alerts oldest-first, capped at 500). Device filtering uses a correlated `EXISTS` subquery; no unbounded queries, no Python-side filtering.
- Audit adds only human actions (`incident.created`, `incident.alert_attached`, `incident.acknowledged`, `incident.resolved`) with allow-listed, secret-free metadata; GETs and automatic alert transitions write nothing.
- Consequences: operators can group related alerts into managed incidents end-to-end; incident update (`PATCH`), CSV export, notifications, and all UI remain later work.

## ADR-013 — M8 incident editing, CSV export, and dashboard summary
**Status:** Accepted (M8). Implemented in `services/api` (`routers/incidents.py` PATCH, new `routers/reports.py`, new `routers/dashboard.py`; schemas `IncidentPatch` gains blank→NULL description normalization; no migration, no new dependency) and `apps/web` (overview consumes one summary request with a presence row, edit panel on `/incidents/[id]`, new `/reports` page with match count and cookie-based download link), tested with 14 new tests plus full-suite regression and live browser verification.
- PATCH allowed in any incident state (including resolved): history rewrites stay detectable through the `incident.updated` audit row (`changed` list), and the PRD's transition rules cover lifecycle (ack/resolve), not metadata edits — so no state gate was invented. Description explicit-null uses `model_fields_set` presence because `None` means both "omitted" and "clear".
- CSV formula guard is whitespace/control/NBSP/ZWNBSP-insensitive and per-line, covering `=`/`+`/`-`/`@`/`|`/`%` leaders; the export streams per-row under a 5000-row cap as the cheap DoS mitigation. Rate limiting stays M9 work.
- Summary computes ADR-010 presence buckets server-side from `last_seen_at` (naive read as UTC) plus per-state GROUP BY counts; the overview drops from 9 to 3 requests per cycle. No status is stored — the API still serves timestamps everywhere else.
- Consequences: no contract item remained Planned after M8.3 except lab rename (added in M9/ADR-014); remaining hardening and the physical pilot are environmental.

## ADR-014 — M9 account/audit administration and TLS-ready cookies
**Status:** Accepted (M9). Implemented in `services/api` (`routers/users.py`, `routers/audit_logs.py`, `GET /api/v1/labs/{id}/members` in `routers/labs.py`, `cookie_secure()` in `security.py`; no migration, no new dependency) and `apps/web` (`/admin`, device registration on `/devices`, enrollment/revoke/deactivate on `/devices/[id]`, Admin nav entry), tested with 18 new API tests plus the full suite and a live browser pass.
- The product could not be operated without these: bootstrap creates one admin, and prior to M9 no API created a second account, assigned a lab member, or read the audit trail — the PRD's "admin manages users" and "view audit records" had no surface. The UI also had no path to create a lab/device or issue an enrollment token, so the MVP flow required curl.
- Users: create/list/update only, global-admin only. Deactivation is the delete path (history and audit rows survive). `role` is global RBAC (`admin|staff|viewer`); lab roles remain separate rows in `lab_memberships`. Password reset revokes that account's sessions; an admin cannot deactivate or demote themselves (`409 SELF_LOCKOUT`) to avoid stranding the only admin.
- Audit read: one admin-only, offset-paginated endpoint reusing the existing rows; new actions `user.created` / `user.updated` join the allow-list, and lab membership changes now write `lab_member.added` / `updated` / `removed` rows (granting lab access is a privilege change worth attributing). No schema change: `audit_logs` already held actor/action/entity/metadata.
- Enrollment actions were already implemented in M4; M9 only surfaces them (raw token shown once, hash at rest, revoke-all semantics unchanged).
- CORS now allows `DELETE`, because removing a lab member from the admin screen is a preflighted cross-origin request; `tests/test_cors.py` pins it.
- App and API must share the browser-visible hostname: the session cookie is `SameSite=Lax`, so a cross-host dev setup silently loses it. The login screen reports that case, and `docs/DEPLOYMENT.md` states the constraint.
- Transport: `LABGUARD_COOKIE_SECURE=1` enables the `Secure` cookie flag. Default stays off so the confirmed plain-HTTP LAN pilot can sign in; TLS deployments must set it. This is the M9 item that needs no TLS termination in the repo.
- Consequences: an admin can now operate the full MVP from the dashboard (create lab → register device → issue token → run agent → alerts/incidents → reports), and account changes are auditable. Remaining M9 work is environmental: TLS termination, backups/restore rehearsal, retention policy approval, and the physical pilot.

## ADR-015: LAN test mode, automatic offline check, request queue
- The API process runs the presence sweep itself every 30 s (`LABGUARD_PRESENCE_SWEEP_SECONDS`, minimum 5, `0` turns it off). This replaces the "no scheduler" position in ADR-011: a silent PC sends nothing, so without a timer "PC offline" alerts appeared only after a button press. It assumes one API process, like the throttles in ADR-007.
- A lab-wide presence rule now applies only to devices in its own lab. A sweep over several labs used to apply it to all of them.
- At most 12 API requests run at once and the rest wait (`ConcurrencyLimitMiddleware`). A request holds its database connection while it waits for a worker thread, so 60 simultaneous heartbeats exhausted the 15-connection pool and stalled for over 30 s. After the change, 360 of 360 heartbeats (60 simulated PCs, 6 rounds, SQLite, one laptop) succeeded, the slowest in 1.8 s.
- `start-lan.bat` runs a production build with its own SQLite file (`labguard-lan.db`), no demo data and no demo sign-in. The plain-HTTP limit from earlier decisions still applies.
- Lab PCs can run a PyInstaller build of the agent (`agent/build-kit.ps1`). It holds no key; each PC gets its own at connect time.

## ADR-016: React 19, Tailwind and shadcn/ui for the landing page
- The landing page uses shadcn/ui components, copied into `apps/web/components/ui`. They need Tailwind CSS 4 and are written for React 19, so the web app moved from React 18.3 to 19.3.
- The console does not use Tailwind. The page reset is left out, `globals.css` moved into the `base` layer, and landing tokens have their own names. Computed styles and screenshots of 14 console pages at two sizes were identical before and after.
- Magic UI's Terminal was planned but not used: it needs an animation library, hides its text until it animates, and ignores reduced motion. A plain `<pre>` replaces it.
- New runtime packages: `radix-ui`, `lucide-react`, `class-variance-authority`, `cn`. Everything is bundled, so the page needs no internet.

## ADR-017: One design system for the landing page and the console
- The console moved to the landing page's look and to shadcn/ui, so ADR-016's split (Tailwind for the landing page only, no page reset) no longer applies. `docs/UI_UX.md` describes the result.
- Coloured row lines, status badges, summary strips and boxed panels are gone. Status is an icon and a word.
- The top bar became a side menu. Forms open in side panels, and browser `confirm()` boxes became dialogs.
- Demo accounts on the sign-in page sign in with one click. They still appear only in demo mode, never in a production build.
- No new packages. The API and its contracts did not change.

## ADR-018: Logo, dark mode, scroll motion and a setup page
- The logo is a monitor whose screen comes to a shield point, with a tick. `components/Logo.tsx` draws it and `app/icon.svg` is the browser-tab copy. Change both together.
- Dark mode uses `next-themes`, the package shadcn/ui documents. It follows the device until someone chooses. The choice stays in that browser's local storage.
- The landing page uses `gsap` (ScrollTrigger, SplitText) for parallax and `lenis` for smooth scrolling, all in `components/LandingMotion.tsx`. The console does not load them. Both are off for visitors who ask for reduced motion, and the page is complete without JavaScript.
- GSAP is free to use under its own standard licence, not MIT. The other two are MIT.
- "How setup works" opens `/setup`. The landing page's console screenshots and install terminal were removed.
- Landing photos are cut-outs with transparent backgrounds, so they work on both themes.

## ADR-019: Hosted demo without the backend
- The public demo on Vercel runs the web app only, built from `apps/web` with `NEXT_PUBLIC_STATIC_DEMO=1`. `lib/demo-api.ts` then answers every API call in the browser with made-up data, and each console page says so.
- Changes stay in the visitor's browser tab (`sessionStorage`). Nothing is sent to a server, any password works for the demo accounts, and setup keys are the text `DEMO-KEY-NOT-REAL`.
- `services/api` stays the authority. When an API rule or response changes, change `lib/demo-api.ts` too. Alert rules do not fire by themselves in the demo; only the offline check opens alerts.
- Never set this variable on a real lab server: it would show made-up PCs instead of real ones.

## Open decisions
- Actual lab OS/version and PC count.
- Internal LAN versus cloud.
- Sampling interval and stale/offline thresholds (M6 proposes display thresholds in ADR-010: online ≤120s, stale ≤600s; agent send interval and server-side alerting thresholds still open).
- College approval and permitted metrics.
- Retention policy (still open; the history endpoint caps windows at 7 days but no downsampling/deletion job exists).
