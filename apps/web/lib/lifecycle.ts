/** Shared M7 alert/incident display helpers (labels never rely on color alone). */
import type { UserOut } from "./api";

export const STATE_LABEL: Record<string, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  resolved: "Resolved",
};

export const SEVERITY_LABEL: Record<string, string> = {
  info: "Info",
  warning: "Warning",
  critical: "Critical",
};

export function stateBadge(state: string): string {
  return `badge badge-state-${state}`;
}

export function severityBadge(severity: string): string {
  return `badge badge-severity-${severity}`;
}

/** Ledger row spine for tables: ok/warn/bad/info/neutral left cue.
 *  Presence and lifecycle states share it: unhandled things (open
 *  alerts/incidents, offline devices) read bad; acknowledged/stale read
 *  warn; healthy/settled things read ok; unseen/info read neutral. */
export function rowSpine(status: string): string {
  switch (status) {
    case "online":
    case "resolved":
      return "spine-ok";
    case "stale":
    case "acknowledged":
    case "warning":
      return "spine-warn";
    case "offline":
    case "open":
    case "critical":
      return "spine-bad";
    case "info":
    case "never_seen":
    default:
      return "spine-neutral";
  }
}

/** Global viewers are read-only everywhere; staff/admin mutation rights are
 *  lab-scoped and enforced server-side (a 403 surfaces the real reason). */
export function canMutate(user: UserOut | null): boolean {
  return user !== null && user.role !== "viewer";
}

/** One alert reading with its unit: "93.4%", or "4 min" for time since check-in. */
export function formatReading(value: number | null, metric: string | undefined): string {
  if (value === null) return metric === "presence" ? "Never seen" : "—";
  if (metric !== "presence") return `${Number(value.toFixed(1))}${metric ? "%" : ""}`;
  if (value < 120) return `${Math.round(value)} s`;
  if (value < 7200) return `${Math.round(value / 60)} min`;
  return `${Number((value / 3600).toFixed(1))} h`;
}

/** Short, non-sensitive reference for actor UUIDs (never a secret). */
export function shortId(id: string | null): string {
  if (id === null) return "—";
  return `${id.slice(0, 8)}…`;
}

/** Friendly text for 409 state conflicts (another tab/user moved first). */
export function conflictMessage(message: string): string {
  return `${message} Refresh to see the current state, then try again.`;
}
