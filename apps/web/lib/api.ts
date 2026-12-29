/** LabGuard API client (M6): human-session auth, typed shapes, safe errors.
 *
 * Sessions are HttpOnly cookies set by POST /api/v1/auth/login, so every
 * request uses `credentials: "include"`. No tokens ever touch localStorage.
 * The API base URL is `NEXT_PUBLIC_API_BASE` when set. Otherwise it is port
 * 8000 on whatever host this page was opened from, so the same build works at
 * http://localhost:3000 and http://<server-lan-ip>:3000 and the SameSite=Lax
 * session cookie always stays on one host.
 */

import { DEMO, DEMO_API_BASE, demoCsvUrl, demoFetch } from "./demo-api";

export const API_BASE = DEMO
  ? DEMO_API_BASE
  : (process.env.NEXT_PUBLIC_API_BASE ??
    (typeof window === "undefined"
      ? "http://localhost:8000"
      : `${window.location.protocol}//${window.location.hostname}:8000`));

/** Address a lab PC's agent must use. An admin browsing on the server itself
 *  sees "localhost", which would be wrong on any other PC, so the launcher's
 *  LAN address wins there. */
export function agentServerUrl(): string {
  const lanHost = process.env.NEXT_PUBLIC_LAN_HOST;
  const url = new URL(API_BASE);
  if (lanHost && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
    url.hostname = lanHost;
  }
  return url.origin;
}

const REQUEST_TIMEOUT_MS = 30_000;

export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  role: string;
  is_active: boolean;
}

/** M9 account administration payloads (global admin only). */
export interface UserCreate {
  email: string;
  password: string;
  display_name: string;
  role: string;
}

export interface UserUpdate {
  display_name?: string;
  password?: string;
  role?: string;
  is_active?: boolean;
}

export interface MemberOut {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
}

/** M9 audit viewer row (allow-listed metadata only, never secrets). */
export interface AuditLogOut {
  id: number;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_display_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface LabOut {
  id: string;
  name: string;
  location: string | null;
  is_active: boolean;
  created_at: string;
}

export interface LabCreate {
  name: string;
  location?: string | null;
}

export interface LabUpdate {
  name?: string;
  location?: string | null;
}

export interface DeviceOut {
  id: string;
  lab_id: string;
  hostname: string;
  display_name: string | null;
  platform: string | null;
  agent_version: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PageOut<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

/** M3 device creation and M4 enrollment payloads, surfaced in M9 UI. */
export interface DeviceCreate {
  lab_id: string;
  hostname: string;
  display_name?: string;
  platform?: string;
  agent_version?: string;
}

export interface DeviceUpdate {
  display_name?: string;
  platform?: string;
  agent_version?: string;
  is_active?: boolean;
}

/** The raw token appears in this response once and never again. */
export interface EnrollmentTokenOut {
  device_id: string;
  credential_id: string;
  token: string;
  issued_at: string;
  expires_at: string | null;
}

export interface RevokeAgentOut {
  device_id: string;
  revoked: number;
}

export interface MetricVolumeOut {
  label: string;
  disk_percent: number;
  used_bytes: number;
  total_bytes: number;
}

export interface MetricOut {
  id: number;
  recorded_at: string;
  agent_timestamp: string | null;
  cpu_percent: number;
  memory_percent: number;
  memory_used_bytes: number | null;
  memory_total_bytes: number | null;
  disk_percent: number | null;
  disk_used_bytes: number | null;
  disk_total_bytes: number | null;
  volumes: MetricVolumeOut[];
}

export interface MetricsHistoryOut {
  items: MetricOut[];
  next_cursor: string | null;
}

/** Contract-shaped error: {"error": {"code": ..., "message": ...}}. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }

  get unauthenticated(): boolean {
    return this.status === 401;
  }
}

/** Extract only the contract's code/message strings; never server internals. */
function toApiError(status: number, body: unknown): ApiError {
  const fallback = `Request failed (HTTP ${status}).`;
  if (typeof body === "object" && body !== null && "error" in body) {
    const err = (body as { error: unknown }).error;
    if (typeof err === "object" && err !== null) {
      const { code, message } = err as { code: unknown; message: unknown };
      if (typeof code === "string" && typeof message === "string") {
        return new ApiError(code, message, status);
      }
    }
  }
  return new ApiError("REQUEST_FAILED", fallback, status);
}

export interface RequestOptions {
  signal?: AbortSignal;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = new URL(`${API_BASE}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: RequestOptions
): Promise<T> {
  let res: Response;
  try {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const signal = options?.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout;
    res = DEMO
      ? await demoFetch(method, path, options?.query, body)
      : await fetch(buildUrl(path, options?.query), {
          method,
          credentials: "include",
          signal,
          headers: body === undefined ? undefined : { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new ApiError("API_TIMEOUT", "The API request timed out. Try again.", 0);
    }
    throw new ApiError(
      "API_UNREACHABLE",
      "The API is not reachable. Start the backend and reload.",
      0
    );
  }
  if (res.status === 204) return undefined as T;
  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    // An expired or revoked session mid-visit: go back to sign-in instead of
    // leaving stale data on screen. /auth/* callers handle 401 themselves.
    if (res.status === 401 && !path.startsWith("/api/v1/auth/")) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full reload drops all stale state
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
    throw toApiError(res.status, parsed);
  }
  return parsed as T;
}

export type Health = { status: string; server_time: string; version: string };

export const api = {
  health(signal?: AbortSignal): Promise<Health> {
    return request<Health>("GET", "/api/v1/health", undefined, { signal });
  },
  login(email: string, password: string, signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("POST", "/api/v1/auth/login", { email, password }, { signal });
  },
  logout(signal?: AbortSignal): Promise<void> {
    return request<void>("POST", "/api/v1/auth/logout", undefined, { signal });
  },
  me(signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("GET", "/api/v1/auth/me", undefined, { signal });
  },
  users(
    params: { q?: string; is_active?: boolean; page?: number; page_size?: number } = {},
    signal?: AbortSignal
  ): Promise<PageOut<UserOut>> {
    return request<PageOut<UserOut>>("GET", "/api/v1/users", undefined, {
      signal,
      query: params,
    });
  },
  createUser(payload: UserCreate, signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("POST", "/api/v1/users", payload, { signal });
  },
  updateUser(id: string, payload: UserUpdate, signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("PATCH", `/api/v1/users/${id}`, payload, { signal });
  },
  auditLogs(
    params: {
      action?: string;
      entity_type?: string;
      entity_id?: string;
      page?: number;
      page_size?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<PageOut<AuditLogOut>> {
    return request<PageOut<AuditLogOut>>("GET", "/api/v1/audit-logs", undefined, {
      signal,
      query: params,
    });
  },
  labs(pageSize = 100, signal?: AbortSignal): Promise<PageOut<LabOut>> {
    return request<PageOut<LabOut>>("GET", "/api/v1/labs", undefined, {
      signal,
      query: { page: 1, page_size: pageSize },
    });
  },
  createLab(payload: LabCreate, signal?: AbortSignal): Promise<LabOut> {
    return request<LabOut>("POST", "/api/v1/labs", payload, { signal });
  },
  updateLab(id: string, payload: LabUpdate, signal?: AbortSignal): Promise<LabOut> {
    return request<LabOut>("PATCH", `/api/v1/labs/${id}`, payload, { signal });
  },
  labMembers(labId: string, signal?: AbortSignal): Promise<MemberOut[]> {
    return request<MemberOut[]>("GET", `/api/v1/labs/${labId}/members`, undefined, { signal });
  },
  addLabMember(
    labId: string,
    userId: string,
    role: string,
    signal?: AbortSignal
  ): Promise<MemberOut> {
    return request<MemberOut>(
      "POST",
      `/api/v1/labs/${labId}/members`,
      { user_id: userId, role },
      { signal }
    );
  },
  removeLabMember(labId: string, userId: string, signal?: AbortSignal): Promise<void> {
    return request<void>("DELETE", `/api/v1/labs/${labId}/members/${userId}`, undefined, {
      signal,
    });
  },
  createDevice(payload: DeviceCreate, signal?: AbortSignal): Promise<DeviceOut> {
    return request<DeviceOut>("POST", "/api/v1/devices", payload, { signal });
  },
  updateDevice(
    id: string,
    payload: DeviceUpdate,
    signal?: AbortSignal
  ): Promise<DeviceOut> {
    return request<DeviceOut>("PATCH", `/api/v1/devices/${id}`, payload, { signal });
  },
  issueEnrollmentToken(id: string, signal?: AbortSignal): Promise<EnrollmentTokenOut> {
    return request<EnrollmentTokenOut>(
      "POST",
      `/api/v1/devices/${id}/enrollment-token`,
      undefined,
      { signal }
    );
  },
  revokeAgent(id: string, signal?: AbortSignal): Promise<RevokeAgentOut> {
    return request<RevokeAgentOut>("POST", `/api/v1/devices/${id}/revoke-agent`, undefined, {
      signal,
    });
  },
  devices(
    params: {
      lab_id?: string;
      q?: string;
      is_active?: boolean;
      status?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ): Promise<PageOut<DeviceOut>> {
    return request<PageOut<DeviceOut>>("GET", "/api/v1/devices", undefined, {
      signal,
      query: params,
    });
  },
  device(id: string, signal?: AbortSignal): Promise<DeviceOut> {
    return request<DeviceOut>("GET", `/api/v1/devices/${id}`, undefined, { signal });
  },
  metrics(
    id: string,
    params: { start?: string; end?: string; limit?: number; cursor?: string },
    signal?: AbortSignal
  ): Promise<MetricsHistoryOut> {
    return request<MetricsHistoryOut>("GET", `/api/v1/devices/${id}/metrics`, undefined, {
      signal,
      query: params,
    });
  },
  alerts(params: AlertFilters = {}, signal?: AbortSignal): Promise<PageOut<AlertOut>> {
    return request<PageOut<AlertOut>>("GET", "/api/v1/alerts", undefined, {
      signal,
      query: params,
    });
  },
  alert(id: string, signal?: AbortSignal): Promise<AlertOut> {
    return request<AlertOut>("GET", `/api/v1/alerts/${id}`, undefined, { signal });
  },
  acknowledgeAlert(id: string, signal?: AbortSignal): Promise<AlertOut> {
    return request<AlertOut>("POST", `/api/v1/alerts/${id}/acknowledge`, undefined, {
      signal,
    });
  },
  resolveAlert(id: string, signal?: AbortSignal): Promise<AlertOut> {
    return request<AlertOut>("POST", `/api/v1/alerts/${id}/resolve`, undefined, {
      signal,
    });
  },
  presenceSweep(labId?: string, signal?: AbortSignal): Promise<PresenceSweepOut> {
    return request<PresenceSweepOut>("POST", "/api/v1/alerts/presence-sweep", undefined, {
      signal,
      query: labId ? { lab_id: labId } : undefined,
    });
  },
  alertRules(
    params: { lab_id?: string; is_enabled?: boolean; page?: number; page_size?: number } = {},
    signal?: AbortSignal
  ): Promise<PageOut<AlertRuleOut>> {
    return request<PageOut<AlertRuleOut>>("GET", "/api/v1/alert-rules", undefined, {
      signal,
      query: params,
    });
  },
  alertRule(id: string, signal?: AbortSignal): Promise<AlertRuleOut> {
    return request<AlertRuleOut>("GET", `/api/v1/alert-rules/${id}`, undefined, {
      signal,
    });
  },
  createAlertRule(payload: AlertRuleCreate, signal?: AbortSignal): Promise<AlertRuleOut> {
    return request<AlertRuleOut>("POST", "/api/v1/alert-rules", payload, { signal });
  },
  updateAlertRule(
    id: string,
    payload: AlertRuleUpdate,
    signal?: AbortSignal
  ): Promise<AlertRuleOut> {
    return request<AlertRuleOut>("PATCH", `/api/v1/alert-rules/${id}`, payload, {
      signal,
    });
  },
  incidents(
    params: IncidentFilters = {},
    signal?: AbortSignal
  ): Promise<PageOut<IncidentOut>> {
    return request<PageOut<IncidentOut>>("GET", "/api/v1/incidents", undefined, {
      signal,
      query: params,
    });
  },
  incident(id: string, signal?: AbortSignal): Promise<IncidentDetailOut> {
    return request<IncidentDetailOut>("GET", `/api/v1/incidents/${id}`, undefined, {
      signal,
    });
  },
  createIncident(payload: IncidentCreate, signal?: AbortSignal): Promise<IncidentDetailOut> {
    return request<IncidentDetailOut>("POST", "/api/v1/incidents", payload, { signal });
  },
  attachAlert(
    incidentId: string,
    alertId: string,
    signal?: AbortSignal
  ): Promise<IncidentDetailOut> {
    return request<IncidentDetailOut>(
      "POST",
      `/api/v1/incidents/${incidentId}/alerts`,
      { alert_id: alertId },
      { signal }
    );
  },
  acknowledgeIncident(id: string, signal?: AbortSignal): Promise<IncidentDetailOut> {
    return request<IncidentDetailOut>("POST", `/api/v1/incidents/${id}/acknowledge`, undefined, {
      signal,
    });
  },
  resolveIncident(
    id: string,
    resolutionNotes?: string,
    signal?: AbortSignal
  ): Promise<IncidentDetailOut> {
    const body = resolutionNotes ? { resolution_notes: resolutionNotes } : undefined;
    return request<IncidentDetailOut>("POST", `/api/v1/incidents/${id}/resolve`, body, {
      signal,
    });
  },
  updateIncident(
    id: string,
    payload: IncidentUpdate,
    signal?: AbortSignal
  ): Promise<IncidentDetailOut> {
    return request<IncidentDetailOut>("PATCH", `/api/v1/incidents/${id}`, payload, {
      signal,
    });
  },
  summary(labId?: string, signal?: AbortSignal): Promise<SummaryOut> {
    return request<SummaryOut>("GET", "/api/v1/dashboard/summary", undefined, {
      signal,
      query: labId ? { lab_id: labId } : undefined,
    });
  },
  /** Direct download URL for the CSV export. Top-level navigation carries the
   *  session cookie (SameSite=Lax allows it), so a plain link downloads. */
  incidentCsvUrl(params: IncidentFilters = {}): string {
    const clean: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        clean[key] = value;
      }
    }
    return DEMO ? demoCsvUrl(clean) : buildUrl("/api/v1/reports/incidents.csv", clean);
  },
};

/** M7 shared enums (backend `Severity` / `AlertState`, exact values). */
export const SEVERITIES = ["info", "warning", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const ALERT_STATES = ["open", "acknowledged", "resolved"] as const;
export type AlertState = (typeof ALERT_STATES)[number];
/** Alert-rule enums (backend `AlertMetric` / `AlertOperator`, exact values). */
export const ALERT_METRICS = ["cpu", "memory", "disk", "presence"] as const;
export type AlertMetric = (typeof ALERT_METRICS)[number];
export const ALERT_OPERATORS = ["gt"] as const;
/** Presence threshold bounds in seconds (backend `MAX_PRESENCE_THRESHOLD_SECONDS`). */
export const MAX_PRESENCE_THRESHOLD_SECONDS = 2592000;
export const MAX_CONSECUTIVE_SAMPLES = 10;
export const MAX_RULE_NAME_LEN = 100;

export interface AlertRuleOut {
  id: string;
  lab_id: string;
  device_id: string | null;
  name: string;
  metric: string;
  operator: string;
  threshold: number;
  consecutive_samples: number;
  severity: string;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

/** One alert instance (M7.3 `AlertOut`). `resolved_by` null with
 *  `resolved_at` set means evaluation auto-resolved on recovery. */
export interface AlertOut {
  id: string;
  rule_id: string;
  lab_id: string;
  device_id: string;
  triggered_value: number | null;
  threshold: number;
  severity: string;
  state: string;
  opened_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  updated_at: string;
}

export interface PresenceSweepOut {
  evaluated_devices: number;
  opened: number;
  resolved: number;
}

export interface IncidentOut {
  id: string;
  lab_id: string;
  title: string;
  description: string | null;
  severity: string;
  state: string;
  alert_count: number;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Incident with attached alerts, oldest attachment first (M7.4). */
export interface IncidentDetailOut extends IncidentOut {
  alerts: AlertOut[];
}

export interface AlertFilters {
  [key: string]: string | number | boolean | undefined | null;
  lab_id?: string;
  device_id?: string;
  rule_id?: string;
  state?: string;
  severity?: string;
  unattached?: boolean;
  page?: number;
  page_size?: number;
}

export interface IncidentFilters {
  [key: string]: string | number | boolean | undefined | null;
  lab_id?: string;
  device_id?: string;
  state?: string;
  severity?: string;
  unattached?: boolean;
  page?: number;
  page_size?: number;
}

/** Create an alert rule (M7.2 `AlertRuleIn`): device_id null watches the whole lab. */
export interface AlertRuleCreate {
  lab_id: string;
  device_id?: string;
  name: string;
  metric: string;
  operator?: string;
  threshold: number;
  consecutive_samples?: number;
  severity?: string;
  is_enabled?: boolean;
}

/** Update a rule (M7.2 `AlertRulePatch`): only provided fields change.
 *  `device_id` is set-only (the backend ignores null); metric/operator/lab
 *  are immutable. There is no delete endpoint. */
export interface AlertRuleUpdate {
  name?: string;
  device_id?: string;
  threshold?: number;
  consecutive_samples?: number;
  severity?: string;
  is_enabled?: boolean;
}

export interface IncidentCreate {
  lab_id: string;
  title: string;
  description?: string;
  severity: string;
  alert_ids: string[];
}

/** Update an incident (M8.1 `IncidentPatch`): only provided fields change. */
export interface IncidentUpdate {
  title?: string;
  description?: string;
  severity?: string;
}

/** Operational counts (M8.3 `SummaryOut`). */
export interface StateCounts {
  open: number;
  acknowledged: number;
  resolved: number;
}

export interface SummaryOut {
  lab_id: string | null;
  devices: {
    total: number;
    never_seen: number;
    online: number;
    stale: number;
    offline: number;
  };
  alerts: StateCounts;
  incidents: StateCounts;
}

/** Parse a server timestamp. Naive values are UTC (server stores UTC). */
export function parseServerTime(value: string | null): number | null {
  if (value === null) return null;
  const stamped = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  const ms = Date.parse(stamped);
  return Number.isNaN(ms) ? null : ms;
}

/** Local date and time for a server timestamp; "—" when absent. */
export function formatTime(value: string | null): string {
  const ms = parseServerTime(value);
  if (ms === null) return value ?? "—";
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Compact relative age, e.g. "45s ago", "12m ago", "3h ago". */
export function ageString(seenMs: number | null, nowMs: number): string {
  if (seenMs === null) return "never";
  const seconds = Math.max(0, Math.floor((nowMs - seenMs) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
