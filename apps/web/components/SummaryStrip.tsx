import Link from "next/link";
import type { DeviceStatus } from "../lib/status";
import { STATUS_LABEL } from "../lib/status";

export type SummaryItem = {
  key: string;
  label: string;
  count: number;
  hint?: string;
  tone?: "ok" | "warn" | "bad" | "neutral";
};

/** One row of counts. Each count opens or toggles the list it counts, so pass
 *  `href` (go to a filtered page) or `onPick` (filter the table below). */
export default function SummaryStrip({
  label,
  items,
  active = "",
  href,
  onPick,
}: {
  label: string;
  items: SummaryItem[];
  active?: string;
  href?: (key: string) => string;
  onPick?: (key: string) => void;
}) {
  return (
    <div className="summary-row" role="group" aria-label={label}>
      {items.map((item) => {
        const body = (
          <>
            <span className="label">
              <span className={`dot dot-${item.tone ?? "neutral"}`} aria-hidden="true" />
              {item.label}
            </span>
            <span className="count num">{item.count}</span>
            {item.hint && <span className="hint">{item.hint}</span>}
          </>
        );
        return href ? (
          <Link className="summary-cell" key={item.key} href={href(item.key)}>
            {body}
          </Link>
        ) : (
          <button
            type="button"
            className="summary-cell"
            key={item.key}
            aria-pressed={active === item.key}
            onClick={() => onPick?.(active === item.key ? "" : item.key)}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}

export function statusItems(counts: Record<DeviceStatus, number>): SummaryItem[] {
  return [
    { key: "online", label: STATUS_LABEL.online, count: counts.online, tone: "ok", hint: "Seen in the last 2 min" },
    { key: "stale", label: STATUS_LABEL.stale, count: counts.stale, tone: "warn", hint: "Quiet for 2 to 10 min" },
    { key: "offline", label: STATUS_LABEL.offline, count: counts.offline, tone: "bad", hint: "Quiet for over 10 min" },
    { key: "never_seen", label: STATUS_LABEL.never_seen, count: counts.never_seen, tone: "neutral", hint: "Setup not finished" },
  ];
}

const STATE_TONE = { open: "bad", acknowledged: "warn", resolved: "ok" } as const;
const STATE_HINT = { open: "Nobody has looked yet", acknowledged: "Someone is on it", resolved: "Fixed or cleared" } as const;

export function stateItems(counts: Record<string, number>): SummaryItem[] {
  return (["open", "acknowledged", "resolved"] as const).map((key) => ({
    key,
    label: { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" }[key],
    count: counts[key] ?? 0,
    tone: STATE_TONE[key],
    hint: STATE_HINT[key],
  }));
}
