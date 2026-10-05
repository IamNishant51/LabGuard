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

/** Global viewers are read-only everywhere; staff/admin mutation rights are
 *  lab-scoped and enforced server-side (a 403 surfaces the real reason). */
export function canMutate(user: UserOut | null): boolean {
  return user !== null && user.role !== "viewer";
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
