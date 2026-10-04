# Ubuntu LTS physical pilot checklist (preparation only)

> Physical Windows/Ubuntu pilot testing was not executed because authorized physical test machines were unavailable.

This is a preparation document. Do not treat it as a completion record.
Target: supported Ubuntu LTS x64 lab PC, Ethernet-connected, lab-administrator approval recorded.

## 1. Prerequisites

- Lab-administrator authorization recorded (machine name, asset tag, approver, date).
- Exact Ubuntu release recorded (`lsb_release -a`), x64 confirmed (`uname -m`).
- Central API reachable on the college LAN at a stable address (DNS name or reserved IP).
- Device record already registered via `POST /api/v1/devices` (lab manager).
- Enrollment token issued once via `POST /api/v1/devices/{id}/enrollment-token` (lab manager hands it to the administrator; raw token is shown once).

## 2. Python environment

- Install Python 3.12 x64 (project runtime is `requires-python ==3.12.*`; do not use 3.14).
- `cd agent && python3 -m venv .venv && .venv/bin/python -m pip install -e .[dev]`
- Verify: `.venv/bin/pytest -q` passes on the pilot machine.

## 3. Agent configuration

```bash
export LABGUARD_API_BASE_URL="http://<lan-server>:8000"
export LABGUARD_AGENT_TOKEN="<SECRET>"
export LABGUARD_INTERVAL_SECONDS="30"
export LABGUARD_REQUEST_TIMEOUT_SECONDS="10"
```

- `LABGUARD_API_BASE_URL` is the LAN API URL (`http(s)://host[:port]`, no credentials).
- `<SECRET>` is the enrollment bearer token placeholder: paste the real token once, never commit it, never log it, never share it beyond the administrator.
- Prefer a dedicated least-privilege service account and restrictive file permissions for the token; validate the target release before writing a systemd unit.
- No `LABGUARD_DEVICE_ID` exists; the server binds identity via the bearer token.

## 4. Enrollment

- Confirm the token belongs to this device record; a credential for device A cannot submit for device B (server returns uniform `401 UNAUTHENTICATED`).
- Record which device record this PC maps to (one record per OS installation, or one shared dual-boot record per the agreed model in `docs/PLATFORM_SUPPORT.md`).

## 5. Startup

- Foreground pilot run: `.venv/bin/python -m labguard_agent`
- Startup prints destination, cadence, timeout — never the token.
- For reboot persistence, use a documented systemd unit only after validating the target release; record required privileges, logs, upgrade, and removal steps.

## 6. Heartbeat verification

- Observe `heartbeat` success lines at the configured cadence (default 30 s).
- On the server, confirm `last_seen_at` advances for this device (dashboard or `GET /api/v1/devices/{id}`).

## 7. Dashboard verification

- Log in to the dashboard, open `/devices`, confirm this PC appears with the expected lab, platform `Linux`/`Ubuntu`, and presence status (`online` when heartbeat age ≤ 120 s).
- Open `/devices/{id}`, confirm CPU/memory charts and the mount-point volume selector render (pseudo-filesystems and inaccessible mounts are omitted, never zero-filled).

## 8. Credential revocation

- Lab manager calls `POST /api/v1/devices/{id}/revoke-agent`.
- Confirm the agent logs `Server rejected the device credential (HTTP 401/403)` and stops rapid retries.
- Confirm dashboard status for the device decays to stale/offline.

## 9. Network failure/retry

- Disconnect Ethernet (or stop the API): confirm bounded retries with backoff, `after 4 attempts` the sample is dropped (no unbounded local queue), next cycle runs on schedule.
- Reconnect: confirm heartbeats resume without manual intervention.

## 10. TLS verification

- The agent uses `verify=True` and never disables TLS verification.
- With HTTPS, confirm heartbeats succeed against a client-trusted certificate.
- Never set an insecure bypass to work around certificate errors; fix the certificate instead.

## 11. Clean shutdown

- Stop with Ctrl+C (or `systemctl stop` for the unit): the loop finishes no new cycle, closes the HTTP client, exits 0.
- Confirm dashboard status decays after the configured timeout.
- To uninstall: stop/disable the unit or process, remove local config (including the token) per policy, revoke the credential, verify `401`, record removal.
