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
