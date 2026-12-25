# Security, privacy, and threat model

## Goal
Only authorized agents submit metrics for their own devices; only authorized staff access or modify records. LabGuard is not a remote-control or surveillance system.

## Main risks and controls
- **Stolen token:** high-entropy unique per-device token, hash at rest, TLS, revocation, no token logs, rotation procedure.
- **Spoofed device:** bind token to device server-side; ignore body-supplied identity for authorization.
- **Unauthorized staff:** server-side RBAC and lab scoping; tests for cross-lab access.
- **Malformed/hostile requests:** Pydantic validation, body limits, rate limits, timeouts, safe errors.
- **Database exposure:** least privilege, private network, secrets outside source control, backups.
- **Browser attacks:** safe rendering, secure cookies, CSRF protection when needed, strict CORS and security headers.
- **Log leaks:** redact authorization headers and secrets.
- **Denial of service:** bounded request size, pagination, indexes, agent interval floor.

## Privacy
Get approval before installation. Publish the metric inventory and purpose. Collect minimum necessary data. Restrict access. Define retention. Keep audit records for administrative changes. Document uninstall and credential revocation.

## Device credentials (M4, implemented)
- **Independent of human sessions:** agents authenticate with a per-device bearer token (`Authorization: Bearer <token>` on `POST /api/v1/agent/heartbeat`); no user session or cookie is accepted or required there. Human endpoints are unchanged.
- **Generation and storage:** each enrollment token is a high-entropy 256-bit opaque value (`security.new_device_token`); only its SHA-256 hex digest is stored (`agent_credentials.token_hash`, unique). The raw token is returned exactly once in the issuance response and is never stored, logged, audited, or returned again.
- **Lifecycle:** credentials are reusable until revoked — not single-use. `expires_at` is reserved and currently always NULL, so no expiry is enforced; revocation is the lifecycle mechanism. Several active credentials may exist per device; `POST /api/v1/devices/{id}/revoke-agent` (lab managers only) revokes all of them at once and is idempotent when nothing is active. Rotation is revoke-then-issue. On a hash collision the server reports `503 TOKEN_COLLISION`; the client retries issuance.
- **Authentication failures are uniform:** missing, unknown, revoked, or expired tokens — and credentials bound to deactivated devices or inactive labs — all return the same `401 UNAUTHENTICATED` (`Invalid or revoked device credential.`), so no state can be probed.
- **Identity binding:** heartbeat device identity comes from the credential association server-side; body-supplied identity fields are accepted but ignored and can never redirect a heartbeat to another device.
- **Audit:** enrollment and revocation write `device.enrollment_issued` / `device.credential_revoked` rows (metadata: `hostname`, `lab_id`, `credential_id` only — never raw tokens). Heartbeats write no audit rows.
- **Throttling:** heartbeats are limited per device (120/min, `429 RATE_LIMITED`, per-process in-memory budget — same single-process assumption as login throttling); CSV exports per account (30/min). Pre-authentication floods stay a reverse-proxy concern. Heartbeat payload size is bounded by schema (required percentages, byte counts, max 32 volumes, length limits).
  Login, heartbeat, and CSV throttles are process-local and must run with one API worker unless a shared rate-limit store is added. Behind a reverse proxy, configure trusted proxy forwarding and ensure the proxy supplies the real client IP; never accept arbitrary client-controlled forwarding headers directly.

## Accounts, sessions, and audit (M9)
- **Account creation is admin-only:** `POST /api/v1/users` (global admin) creates staff/viewer/admin accounts. There is no self-registration and no user delete; deactivation (`is_active=false`) blocks login and invalidates existing sessions through the per-request active-account check.
- **Password reset revokes sessions:** an admin `PATCH /api/v1/users/{id}` with a new password re-hashes it and revokes every active session of that account, so a stolen session dies with the reset. Tokens and hashes never appear in responses or audit metadata.
- **Self-lockout guard:** an admin cannot deactivate or change the role of their own account (`409 SELF_LOCKOUT`), so the last signed-in admin cannot strand the deployment.
- **Audit read is admin-only:** `GET /api/v1/audit-logs` exposes the same allow-listed metadata written by the audit writer; it never contains passwords, hashes, or raw tokens.
- **Cookie transport:** `LABGUARD_COOKIE_SECURE=1` adds the `Secure` flag to the session cookie. It stays off by default only for the plain-HTTP LAN pilot; any HTTPS deployment must set it. `HttpOnly`, `SameSite=Lax`, `Path=/` are always set.

## Retention

The starting retention policy is 30 days for raw metrics and metric volumes, with expired human sessions removed immediately and revoked sessions retained for 7 days for incident review. The college must approve these periods before applying deletion. Run `services/api/.venv/Scripts/python services/api/retention.py` for a dry run; set `LABGUARD_RETENTION_APPROVED=1` and add `--apply` only after approval. The command deletes metrics in bounded SQL statements, their volume rows, and expired/revoked sessions. Audit rows and incidents are retained separately.

## Production checklist
- [ ] HTTPS and valid certificate.
- [ ] Secrets outside source control.
- [ ] Unique revocable agent credentials.
- [ ] Password hashing or trusted identity provider.
- [ ] RBAC and lab-scope tests.
- [ ] Login/ingestion rate limits.
- [ ] Restricted CORS.
- [ ] Database not public.
- [ ] Backup and restore test.
- [ ] Dependency audit and lockfiles.
- [ ] Safe logs.
- [ ] Install/uninstall and retention procedure.

## Credential incident
Revoke leaked token, issue replacement, inspect audit logs, and remove leaked secret from repository history where appropriate. Deleting it from the latest file alone does not make it safe.
