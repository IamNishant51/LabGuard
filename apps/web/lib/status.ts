/** Device presence status (M6, proposed ADR-010 thresholds).
 *
 * These are application display thresholds computed from the
 * server-recorded `last_seen_at` — NOT measurements of agent health:
 * - never_seen: the device has no recorded heartbeat yet.
 * - online:     last heartbeat is at most 120s old.
 * - stale:      last heartbeat is older than 120s and at most 600s old.
 * - offline:    last heartbeat is older than 600s.
 *
 * Boundaries are inclusive on the fresher side (age <= 120s is online,
 * age <= 600s is stale) so every age maps to exactly one status.
 * Pure function of (seenMs, nowMs) for deterministic testing.
 */

export type DeviceStatus = "online" | "stale" | "offline" | "never_seen";

export const ONLINE_WITHIN_SECONDS = 120;
export const STALE_WITHIN_SECONDS = 600;

export function deviceStatus(seenMs: number | null, nowMs: number): DeviceStatus {
  if (seenMs === null) return "never_seen";
  const ageSeconds = (nowMs - seenMs) / 1000;
  if (ageSeconds <= ONLINE_WITHIN_SECONDS) return "online";
  if (ageSeconds <= STALE_WITHIN_SECONDS) return "stale";
  return "offline";
}

export const STATUS_LABEL: Record<DeviceStatus, string> = {
  online: "Online",
  stale: "Delayed",
  offline: "Offline",
  never_seen: "Not connected",
};
