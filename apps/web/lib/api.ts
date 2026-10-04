/** LabGuard API client (M6): human-session auth, typed shapes, safe errors.
 *
 * Sessions are HttpOnly cookies set by POST /api/v1/auth/login, so every
 * request uses `credentials: "include"`. No tokens ever touch localStorage.
 * The API base URL is deployment configuration (not a secret) and keeps the
 * M1 convention `NEXT_PUBLIC_API_BASE`, defaulting to localhost:8000.
 */

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  role: string;
  is_active: boolean;
}

export interface LabOut {
  id: string;
  name: string;
  location: string | null;
  is_active: boolean;
  created_at: string;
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

function buildUrl(path: string, query?: RequestOptions["query"]): string {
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
    res = await fetch(buildUrl(path, options?.query), {
      method,
      credentials: "include",
      signal: options?.signal,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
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
  if (!res.ok) throw toApiError(res.status, parsed);
  return parsed as T;
}

export const api = {
  login(email: string, password: string, signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("POST", "/api/v1/auth/login", { email, password }, { signal });
  },
  logout(signal?: AbortSignal): Promise<void> {
    return request<void>("POST", "/api/v1/auth/logout", undefined, { signal });
  },
  me(signal?: AbortSignal): Promise<UserOut> {
    return request<UserOut>("GET", "/api/v1/auth/me", undefined, { signal });
  },
  labs(pageSize = 100, signal?: AbortSignal): Promise<PageOut<LabOut>> {
    return request<PageOut<LabOut>>("GET", "/api/v1/labs", undefined, {
      signal,
      query: { page: 1, page_size: pageSize },
    });
  },
  devices(
    params: {
      lab_id?: string;
      q?: string;
      is_active?: boolean;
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
};

/** Parse a server timestamp. Naive values are UTC (server stores UTC). */
export function parseServerTime(value: string | null): number | null {
  if (value === null) return null;
  const stamped = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  const ms = Date.parse(stamped);
  return Number.isNaN(ms) ? null : ms;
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
