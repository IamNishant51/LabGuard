# API contract v1

All routes are under `/api/v1`. If implementation changes a route or payload, update this document and tests together.

Sections marked **Implemented (M2)** through **Implemented (M9)** match the code and tests. All documented v1 routes are implemented; there are no Planned items.

## Auth — Implemented (M2)
Session credential: an opaque token issued at login. Browsers receive it in the `labguard_session` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure=False` until TLS lands); API clients send the same value as `Authorization: Bearer <token>`. Cookie takes precedence when both are present.

### `POST /api/v1/auth/bootstrap`
Creates the initial global admin. Works only when no users exist.
Request: `{ "email": "...", "password": "...", "display_name": "..." }` — email is normalized (trimmed, lowercased, must match `user@host.tld`); password minimum 12 characters and maximum 72 bytes; display name must be non-blank, max 100 chars.
Responses: `201` with the user object (role forced to `admin`); `403` `BOOTSTRAP_CLOSED` once any user exists; `422` for invalid input. On PostgreSQL concurrent bootstraps are serialized by a transaction-scoped advisory lock so exactly one wins.

### `POST /api/v1/auth/login`
Request: `{ "email": "...", "password": "..." }` (email normalized as above).
Responses: `200` with the user object plus `Set-Cookie: labguard_session=...`; `401` `UNAUTHENTICATED` for unknown user, wrong password, or inactive account (identical response); `429` `RATE_LIMITED` after more than 20 attempts per 60 seconds from one client IP (every login POST counts, success or failure; buckets are per-process, in-memory); `422` for invalid input.

### `POST /api/v1/auth/logout`
Requires authentication. Sets `revoked_at` on the current session, clears the cookie. Response: `204` (no body); `401` without a valid session.

### `GET /api/v1/auth/me`
Requires authentication. Response: `200` with the user object; `401` `UNAUTHENTICATED` for missing, unknown, expired, revoked, or inactive-account sessions.

User object shape: `{ "id": "<uuid>", "email": "...", "display_name": "...", "role": "admin|staff|viewer", "is_active": true }`. Password hashes and session tokens are never serialized.

## Staff accounts — Implemented (M9)
Global-admin only. Bootstrap creates the first admin; these routes create and maintain every other account. There is no delete: deactivation blocks login and keeps history.

### `POST /api/v1/users`
Request: `{ "email": "...", "password": "...", "display_name": "...", "role": "admin|staff|viewer" }` (email normalized; password 12+ chars, max 72 bytes; display name 100 max; role defaults to `staff`).
Responses: `201` with the user object; `401` unauthenticated; `403` for non-admins; `409` `USER_EXISTS` when the normalized email is taken; `422` for invalid input. Writes a `user.created` audit row (metadata: `email`, `display_name`, `role`) in the same transaction — never the password or hash.

### `GET /api/v1/users`
Global admin only. Query: `q` (optional, max 100; case-insensitive substring on email or display name), `is_active` (optional boolean), `page` (default 1), `page_size` (default 25, 1–100). Response: `200` paginated `UserOut` objects ordered by email.

### `PATCH /api/v1/users/{user_id}`
Global admin only. Request: any subset of `{ "display_name", "password", "role", "is_active" }`; an empty or unchanged patch is a no-op with no audit row.
Changing `password` hashes the new value and revokes every active session of that account (a reset also signs out a stolen session). Responses: `200` with the user object; `403` non-admin; `404` `USER_NOT_FOUND`; `409` `SELF_LOCKOUT` when an admin tries to deactivate or change the role of their own account; `422` invalid input. A change writes one `user.updated` audit row (metadata: `email`, `display_name`, `role`, `is_active`, `changed`).

## Audit log — Implemented (M9)
### `GET /api/v1/audit-logs`
Global admin only. Query: `action` (exact, e.g. `device.registered`), `entity_type` (e.g. `device`), `entity_id`, `page` (default 1), `page_size` (default 25, 1–100). Response: `200` `{ "items": [{ "id", "actor_user_id", "actor_email", "actor_display_name", "action", "entity_type", "entity_id", "metadata", "created_at" }], "page", "page_size", "total" }`, newest first. Metadata is the allow-listed write-time payload and never contains secrets. Reads write no audit rows. `401` unauthenticated; `403` non-admin.

## Labs — Implemented (M2)
Lab object shape: `{ "id": "<uuid>", "name": "...", "location": "...|null", "is_active": true, "created_at": "<utc-iso>" }`.

### `POST /api/v1/labs`
Global admin only. Request: `{ "name": "...", "location": "...|null" }` (name stripped, non-blank, max 100; location max 200).
Responses: `201` with the lab; `401` unauthenticated; `403` for non-admins; `409` `LAB_EXISTS` on duplicate name; `422` for invalid input.

### `GET /api/v1/labs`
Requires authentication. Global admins see all active labs; other users see only active labs they belong to, ordered by name. Query: `page` (default 1, min 1), `page_size` (default 25, 1–100). Response: `200` `{ "items": [...], "page": 1, "page_size": 25, "total": 0 }`; out-of-range pages clamp to the last page. `401` unauthenticated; `422` for out-of-range paging.

### `GET /api/v1/labs/{lab_id}`
Requires authentication. Global admins may read any active lab; other users only labs they belong to. Responses: `200` with the lab; `404` `LAB_NOT_FOUND` for missing/inactive labs and for labs the caller may not see; `401` unauthenticated; `422` for a non-UUID id.

### `PATCH /api/v1/labs/{lab_id}`
Implemented (M9). Global admin only. Request: any subset of `{ "name", "location" }`; `location: null` clears it, an omitted field is unchanged, and an empty or unchanged patch writes no audit row. Responses: `200` with the lab; `403` non-admin; `404` `LAB_NOT_FOUND` for missing/inactive labs; `409` `LAB_EXISTS` when the new name is taken; `422` invalid input. A change writes one `lab.updated` audit row (metadata: `lab_id`, `name`, `changed`; `changed` names the edited fields).

### `GET /api/v1/labs/{lab_id}/members`
Implemented (M9). Requires authentication; same lab visibility as `GET /api/v1/labs/{lab_id}`. Response: `200` with a plain list (max 500, ordered by display name) of `{ "user_id", "email", "display_name", "role" }`. `401` unauthenticated; `404` `LAB_NOT_FOUND` for missing, inactive, or invisible labs. Reads write no audit rows.

### `POST /api/v1/labs/{lab_id}/members`
Lab managers only (global admins, or members holding the lab `admin` role). Request: `{ "user_id": "<uuid>", "role": "admin|staff|viewer" }` (default `viewer`). Creates the membership or updates the role of an existing one.
Responses: `201` `{ "user_id": "<uuid>", "email": "...", "display_name": "...", "role": "..." }`; `404` `LAB_NOT_FOUND` for missing/inactive labs, callers without membership, or missing membership on delete; `404` `USER_NOT_FOUND` for missing/inactive users; `403` for members without the manager role; `401` unauthenticated; `422` for invalid input. Creating a membership writes a `lab_member.added` audit row, changing its role writes `lab_member.updated`, and re-sending the current role writes nothing (metadata: `lab_id`, `user_id`, `email`, `role`).

### `DELETE /api/v1/labs/{lab_id}/members/{user_id}`
Lab managers only. Responses: `204` (no body); same 401/403/404 rules as above. Removing a membership writes a `lab_member.removed` audit row.

## Devices — Implemented (M3)
Device object shape: `{ "id": "<uuid>", "lab_id": "<uuid>", "hostname": "...", "display_name": "...|null", "platform": "...|null", "agent_version": "...|null", "is_active": true, "last_seen_at": null, "created_at": "<utc-iso>", "updated_at": "<utc-iso>" }`. `last_seen_at` is always null in M3 — nothing writes it until the M4 heartbeat lands.

Device identity is the (`lab_id`, `hostname`) pair. Hostnames are normalized on input (trimmed, lowercased) and must be non-blank, max 255 chars, and match `[a-z0-9][a-z0-9._-]*` (letters, digits, dots, underscores, hyphens); the same hostname may exist in different labs. Identity fields are immutable: `PATCH` accepts only `display_name` (max 255), `platform` (max 32), `agent_version` (max 32), and `is_active`; unknown fields such as `hostname` or `lab_id` are ignored, never applied. There are no device credentials, enrollment tokens, or per-device secrets anywhere in M3.

Reads follow lab visibility: global admins may read devices in any active lab; other users only devices in active labs they belong to (any membership role, including viewer). Deactivated devices stay visible to authorized callers — deactivation is the delete path and managers need the record to re-enable it. Anything the caller may not see reads as the device missing, never as a lab problem, so device IDs cannot probe lab membership. Writes require lab managers (global admins, or members holding the lab `admin` role).

### `POST /api/v1/devices`
Lab managers only. Request: `{ "lab_id": "<uuid>", "hostname": "...", "display_name": "...|null", "platform": "...|null", "agent_version": "...|null" }`.
Responses: `201` with the device (hostname stored normalized); `401` unauthenticated; `404` `LAB_NOT_FOUND` for a missing/inactive lab and for labs the caller does not manage (members without the manager role get `403`, not 404); `409` `DEVICE_EXISTS` when the (`lab_id`, `hostname`) identity already exists, including when a concurrent registration wins the race; `422` for invalid input. Writes a `device.registered` audit row in the same transaction.

### `GET /api/v1/devices`
Requires authentication. Lists devices in active labs the caller may see, ordered by hostname then id. Query: `lab_id` (optional UUID filter — a value pointing at an invisible lab returns `404` `LAB_NOT_FOUND`, never an empty list), `q` (optional, max 100 chars; case-insensitive substring match on hostname or display name, blank means no filtering), `is_active` (optional boolean), `status` (optional: `online`, `stale`, `offline` or `never_seen`, using the ADR-010 limits; any other value returns `422` `INVALID_FILTER`), `page` (default 1, min 1), `page_size` (default 25, 1–100). Response: `200` `{ "items": [...], "page": 1, "page_size": 25, "total": 0 }`; out-of-range pages clamp to the last page. `401` unauthenticated; `404` for an invisible `lab_id` filter; `422` for out-of-range paging or a non-UUID filter.

### `GET /api/v1/devices/{device_id}`
Requires authentication. Responses: `200` with the device; `404` `DEVICE_NOT_FOUND` for missing devices and for devices the caller may not see (including devices in invisible or inactive labs); `401` unauthenticated; `422` for a non-UUID id.

### `PATCH /api/v1/devices/{device_id}`
Lab managers only (global admin, or the lab `admin` role on the device's lab). Request: any subset of `{ "display_name", "platform", "agent_version", "is_active" }` — an empty patch succeeds as a no-op without writing an audit row. Only fields whose value actually changes are recorded.
Responses: `200` with the updated device; `401` unauthenticated; `403` for lab members without the manager role; `404` `DEVICE_NOT_FOUND` for missing devices, devices the caller may not see, and devices whose lab the caller does not manage; `422` for invalid input. A metadata change writes `device.updated`; flipping `is_active` writes `device.deactivated` (false) or `device.reactivated` (true) instead. Audit rows are written in the same transaction as the device change, so a failed request leaves neither a partial device nor a stray audit row.

Audit rows are write-only in M3: there is no audit-read endpoint. Each row records the acting user, the action, the device id, and metadata limited to `hostname`, `lab_id`, `is_active`, `changed`, `credential_id`, plus the device fields supplied at registration — never credentials, tokens, or secrets.

## Devices — Implemented (M4): enrollment and revocation
Lab managers only, under the same visibility rules as `PATCH`: unknown or invisible devices read as `404` `DEVICE_NOT_FOUND`; members without the manager role get `403`.

### `POST /api/v1/devices/{device_id}/enrollment-token`
Issues a per-device bearer token for the agent. The raw token is returned exactly once in this response — it is never stored, logged, audited, or returned again. Only the SHA-256 hash is kept (`agent_credentials.token_hash`, unique). The credential has no expiry (`expires_at` is null; revocation is the lifecycle mechanism) and works for heartbeats until revoked, even if more credentials are issued later for the same device. Rotation is revoke-then-issue.
Responses: `201` `{ "device_id": "<uuid>", "credential_id": "<uuid>", "token": "<raw-once>", "issued_at": "<utc-iso>", "expires_at": null }`; `401` unauthenticated; `403` for lab members without the manager role; `404` `DEVICE_NOT_FOUND` for missing/invisible devices; `422` for a non-UUID id. Writes a `device.enrollment_issued` audit row (metadata: `hostname`, `lab_id`, `credential_id`) in the same transaction.

### `POST /api/v1/devices/{device_id}/revoke-agent`
Revokes every active credential for the device. Idempotent: when nothing is active it succeeds with `{"device_id": "<uuid>", "revoked": 0}` and writes no audit row (mirroring the M3 no-op-patch rule). Otherwise one `device.credential_revoked` audit row is written per revoked credential (metadata: `hostname`, `lab_id`, `credential_id`), in the same transaction.
Responses: `200` `{ "device_id": "<uuid>", "revoked": <count> }`; same 401/403/404 rules as above; `422` for a non-UUID id.

## Agent heartbeat — Implemented (M4)
### `POST /api/v1/agent/heartbeat`
Auth: per-device bearer token in `Authorization: Bearer <token>` — no human session or cookie is accepted or required here. Device identity comes from the credential association, never from a body field (`hostname` in the body is accepted but ignored).

Request: `{ "platform": "Windows|null", "agent_version": "0.4.0|null", "agent_timestamp": "<utc-iso>|null", "metrics": { "cpu_percent": 0–100, "memory_percent": 0–100, "memory_used_bytes": ">=0|null", "memory_total_bytes": ">=0|null", "disk_percent": "0–100|null", "disk_used_bytes": ">=0|null", "disk_total_bytes": ">=0|null", "volumes": [{ "label": "...", "disk_percent": 0–100, "used_bytes": ">=0", "total_bytes": ">=0" }] } }` — `cpu_percent` and `memory_percent` are required; at most 32 volumes; labels non-blank, max 64 chars; `platform`/`agent_version` max 32 chars.

Effect (single transaction): inserts one `metrics` row plus its `metric_volumes` rows, stamps `devices.last_seen_at` and `agent_credentials.last_used_at` from the server clock (`recorded_at`), and refreshes the device's reported `platform`/`agent_version` when supplied (each heartbeat reports the currently running OS). Heartbeats write no audit rows.
Responses: `200` `{ "accepted": true, "server_time": "<utc-iso>" }`; `401` `UNAUTHENTICATED` with message `Invalid or revoked device credential.` for missing, unknown, revoked, or expired tokens and for credentials bound to deactivated devices or inactive labs (identical response in all cases); `422` for invalid payload; `429` `RATE_LIMITED` past 120 heartbeats per device per 60 s (per-process in-memory budget, same deployment assumption as login throttling).

Telemetry history is implemented in M6 below; alerts (M7.3), incidents (M7.4), incident update (M8.1), CSV export (M8.2), dashboard summary (M8.3), and account/audit administration (M9) are implemented. `PATCH /api/v1/labs/{lab_id}` (rename/relocate) is implemented as part of the M9 surface.

### Heartbeat example
Identity fields in the body are ignored; the bearer token decides the device:
```json
{
  "agent_version": "0.1.0",
  "platform": "Windows",
  "hostname": "LAB-PC-023",
  "metrics": {
    "cpu_percent": 24.8,
    "memory_percent": 68.2,
    "memory_used_bytes": 7300000000,
    "memory_total_bytes": 16000000000,
    "volumes": [
      {"label": "C:", "disk_percent": 71.4, "used_bytes": 250000000000, "total_bytes": 350000000000}
    ]
  }
}
```
Server sets `recorded_at` and `last_seen_at` from its own clock. Returns `{ "accepted": true, "server_time": "<utc-iso>" }`. Expected statuses: 200 accepted, 401 invalid/revoked token, 422 invalid payload, 429 past the per-device ingestion budget (120/min).

## Devices — Implemented (M6): metric history
### `GET /api/v1/devices/{device_id}/metrics`
Requires a human session. Returns stored heartbeat rows for one device, newest first, for the monitoring dashboard. Reads follow the same lab visibility as `GET /api/v1/devices/{device_id}`: unknown or invisible devices read as `404` `DEVICE_NOT_FOUND`, so history cannot probe lab membership. Agent bearer tokens are not accepted here.

Query: `start` (optional ISO-8601, inclusive; naive values are assumed UTC), `end` (optional ISO-8601, exclusive; defaults to now), `limit` (default 200, 1–500), `cursor` (optional opaque keyset cursor from a previous `next_cursor`). When `start` is omitted it defaults to 24 hours before the effective `end`. The requested window (`end` minus `start`) may not exceed 7 days.

Ordering is deterministic: `recorded_at` descending, then row `id` descending. Pagination is keyset-based — each response carries `next_cursor` (null when the page is the last), and newly arriving heartbeats never shift or duplicate pages. Volumes ride along in each item via one eager load (no N+1); the `(device_id, recorded_at)` index from migration `0003` serves the range scan, so M6 adds no migration.

Response: `200` `{ "items": [{ "id": 1, "recorded_at": "<utc-iso>", "agent_timestamp": "<utc-iso>|null", "cpu_percent": 24.8, "memory_percent": 68.2, "memory_used_bytes": 7300000000|null, "memory_total_bytes": 16000000000|null, "disk_percent": 71.4|null, "disk_used_bytes": 250000000000|null, "disk_total_bytes": 350000000000|null, "volumes": [{ "label": "C:", "disk_percent": 71.4, "used_bytes": 250000000000, "total_bytes": 350000000000 }] }], "next_cursor": "<opaque>|null" }`. Volumes are sorted by label. The shape carries dashboard fields only — no credential hashes, bearer tokens, or session secrets.
Errors: `401` unauthenticated; `404` `DEVICE_NOT_FOUND` for missing/invisible devices; `422` `INVALID_TIMESTAMP` for unparseable bounds, `INVALID_RANGE` when `start` is not earlier than `end` or the window exceeds 7 days, `INVALID_CURSOR` for a malformed cursor, plus FastAPI validation errors for out-of-range `limit` or a non-UUID id.

## Admin — Implemented through M4 (labs CRUD in M2; device register/list/get/patch in M3)
- `GET/POST /api/v1/labs` — Implemented (M2)
- `PATCH /api/v1/labs/{lab_id}` — Implemented (M9: global-admin-only rename/relocate/clear-location, `409 LAB_EXISTS` on duplicate name with savepoint-contained race, no-op writes no audit, `lab.updated` audit row)
- `GET/POST /api/v1/devices` — Implemented (M3)
- `GET /api/v1/devices/{device_id}` — Implemented (M3)
- `PATCH /api/v1/devices/{device_id}` — Implemented (M3)
- `POST /api/v1/devices/{device_id}/enrollment-token` — Implemented (M4)
- `POST /api/v1/devices/{device_id}/revoke-agent` — Implemented (M4)
- `POST /api/v1/agent/heartbeat` — Implemented (M4)
- `GET /api/v1/devices/{device_id}/metrics` — Implemented (M6: bounded history, keyset pagination, dashboard-only fields)
- `GET /api/v1/alerts` — Implemented (M7.3: lab/device/rule/state/severity/unattached filters, offset pages newest-first, lab-masked)
- `GET /api/v1/alerts/{alert_id}` — Implemented (M7.3, lab-masked)
- `POST /api/v1/alerts/{alert_id}/acknowledge` — Implemented (M7.3, operator+)
- `POST /api/v1/alerts/{alert_id}/resolve` — Implemented (M7.3, operator+, manual stamp)
- `POST /api/v1/alerts/presence-sweep` — Implemented (M7.3: lab-scoped operator sweep, unscoped admin-only; returns counts)
- `POST /api/v1/incidents` — Implemented (M7.4: create from 1–100 same-lab alerts, operator+, transactional, lab-masked)
- `GET /api/v1/incidents` — Implemented (M7.4: lab/device/state/severity filters, offset pages newest-first, lab-masked)
- `GET /api/v1/incidents/{incident_id}` — Implemented (M7.4: detail with attached alerts, lab-masked)
- `POST /api/v1/incidents/{incident_id}/alerts` — Implemented (M7.4: attach one same-lab alert, operator+)
- `POST /api/v1/incidents/{incident_id}/acknowledge` — Implemented (M7.4, operator+)
- `POST /api/v1/incidents/{incident_id}/resolve` — Implemented (M7.4, operator+, optional notes)
- `PATCH /api/v1/incidents/{incident_id}` — Implemented (M8.1: operator+ title/description/severity edit, no-op writes no audit, lab-masked 404)

Raw enrollment token is returned once only.

## Dashboard and maintenance — Implemented (M8.3)
- `GET /api/v1/dashboard/summary`

### `GET /api/v1/dashboard/summary`
Requires a human session. Returns exact counts for the dashboard overview in one bounded request: device presence buckets plus alert/incident state counts, optionally scoped to one lab (`lab_id`). Presence buckets reuse the ADR-010 display thresholds (`online` age ≤120 s, `stale` ≤600 s, `offline` beyond, `never_seen` with no heartbeat), computed from server-recorded `last_seen_at` (naive values read as UTC); only active devices in active labs the caller may see are counted.
Response: `200` `{ "lab_id": "<uuid>|null", "devices": { "total", "never_seen", "online", "stale", "offline" }, "alerts": { "open", "acknowledged", "resolved" }, "incidents": { ... } }`. An invisible `lab_id` reads as `404` `LAB_NOT_FOUND`; `401` unauthenticated; `422` for a non-UUID id. Reads write no audit rows.

### `GET /api/v1/reports/incidents.csv`
Requires a human session. Exports incidents the caller may see (same lab visibility as `GET /api/v1/incidents`, including viewers), newest first, capped at 5000 rows. Query filters mirror the list endpoint: `lab_id`, `device_id`, `state`, `severity` — an invisible `lab_id`/`device_id` reads as 404 (`LAB_NOT_FOUND`/`DEVICE_NOT_FOUND`), an invalid `state`/`severity` as 422 `INVALID_FILTER`.
Response: `200` with `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="incidents.csv"`, streamed per-row (a max-size export never sits wholly in memory twice). Columns: `id, lab_id, lab_name, title, description, severity, state, alert_count, acknowledged_at, acknowledged_by, resolved_at, resolved_by, resolution_notes, created_at, updated_at`. Cells are stdlib-CSV escaped (commas, quotes, newlines round-trip); a cell is single-quote guarded when any line's first visible character is `=`, `+`, `-`, `@`, `|`, or `%` — leading whitespace/control characters and NBSP/ZWNBSP padding are inspected, not trusted — against spreadsheet formula injection. Timestamps render as ISO-8601, nulls as empty. Exports write no audit rows. `401` unauthenticated. Past 30 exports per account per 60 s the endpoint answers `429` `RATE_LIMITED` (per-process in-memory budget, same deployment assumption as login throttling).

### `PATCH /api/v1/incidents/{incident_id}`
Requires lab-operator role on the incident's lab (global admins, or members holding the lab `admin` role). Request: any subset of `{ "title" (1–200, non-blank), "description" (max 2000, optional), "severity" (info|warning|critical) }` — an empty patch succeeds as a no-op without writing an audit row, mirroring the device PATCH rule. Only fields whose value actually changes are recorded. Edits are allowed in any incident state (including resolved) and stay audited via `incident.updated`; blank/omitted-vs-null for `description` is decided by field presence, so explicitly clearing stores NULL like creation does.
Responses: `200` with the incident detail (incident fields plus attached alerts oldest-first, capped at 500); `401` unauthenticated; `403` for lab members without the operator role; `404` `INCIDENT_NOT_FOUND` for missing incidents and incidents the caller may not see; `422` for invalid input. A change writes one `incident.updated` audit row (metadata: `lab_id`, `incident_id`, `title`, `severity`, `changed`) in the same transaction.

## Pagination
Use `{ "items": [], "page": 1, "page_size": 25, "total": 0 }`. Bound page size (e.g. 1–100); use allow-listed sort fields and stable sorting.

## Errors
Use `{ "error": { "code": "DEVICE_NOT_FOUND", "message": "The requested device was not found." } }`. Never expose stack traces, SQL, filesystem paths, internal hostnames, or secrets.
Implemented (M2) error codes: `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `LAB_NOT_FOUND` (404), `USER_NOT_FOUND` (404), `BOOTSTRAP_CLOSED` (403), `LAB_EXISTS` (409), `RATE_LIMITED` (429). Implemented (M9) error codes: `USER_EXISTS` (409), `SELF_LOCKOUT` (409). Implemented (M3) error codes: `DEVICE_NOT_FOUND` (404, also used to mask devices the caller may not see), `DEVICE_EXISTS` (409). Implemented (M4) error codes: `TOKEN_COLLISION` (503, enrollment issuance only — retry issuance). Device heartbeat auth reuses `UNAUTHENTICATED` (401) with the message `Invalid or revoked device credential.` for all credential failures. Implemented (M6) error codes: `INVALID_TIMESTAMP` (422), `INVALID_RANGE` (422), `INVALID_CURSOR` (422) — all on the metrics-history endpoint. Implemented (M7.2/M7.3) error codes: `ALERT_RULE_NOT_FOUND` (404, masked), `ALERT_NOT_FOUND` (404, masked), `RULE_DEVICE_MISMATCH` (422), `INVALID_THRESHOLD` (422), `INVALID_CONSECUTIVE_SAMPLES` (422), `INVALID_FILTER` (422, alert list filters), `INVALID_STATE_TRANSITION` (409, acknowledge/resolve). Implemented (M7.4) error codes: `INCIDENT_NOT_FOUND` (404, masked), `ALERT_ALREADY_ATTACHED` (409, duplicate or cross-incident attachment). FastAPI request-validation failures return `422`.

## Authorization
Admin: all authorized resources and user/device administration.
Staff: view authorized labs, manage alerts/incidents there.
Viewer: read-only authorized labs.
Enforce server-side, including cross-lab access checks.
M2 implements the lab half of this: global admins see all active labs, other users only labs they belong to, lab management requires the lab `admin` role, and anything the caller may not see is 404 (see Labs above). M3 adds device register/list/get/patch under the same model — reads follow lab visibility, writes require lab managers, cross-lab access is 404-masked — but issues no device credentials. M4 adds enrollment-token issuance, credential revocation, and heartbeat bearer auth under the same manager-write model; alerts and incidents remain planned. M6 adds the human-session metrics-history read under the same device-visibility model — history reads never reveal whether an invisible device exists. M7.2 adds alert-rule management (manager writes, member reads, masked 404s). M7.3 adds alert reads (member-visible), acknowledge/resolve (operator writes, masked 404s), and the presence sweep (lab-scoped operator, unscoped admin-only). M7.4 adds incident reads (member-visible), creation/attachment/acknowledge/resolve (operator writes, masked 404s, transactional creation). M8.1 adds incident title/description/severity editing (operator writes, no-op writes no audit, explicit-null clearing via field presence, allowed in any state and audited). M8.2 adds the member-visible CSV export (same filters as the list, 5000-row cap, per-row streaming, formula-guard escaping, no audit writes). M8.3 adds the member-visible dashboard summary (presence buckets plus alert/incident state counts, optional lab scope, no audit writes). M9 adds global-admin account management (`POST/GET/PATCH /api/v1/users`), the global-admin audit-log read (`GET /api/v1/audit-logs`), and the member-visible lab roster (`GET /api/v1/labs/{lab_id}/members`).
