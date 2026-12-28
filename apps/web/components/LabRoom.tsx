"use client";

import { useRef, useState } from "react";
import { ClockIcon, PlugIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Same four statuses, words and colours as the console.
const STATUS = {
  online: "Online",
  stale: "Delayed",
  offline: "Offline",
  never_seen: "Not connected",
} as const;
type Status = keyof typeof STATUS;

type Pc = {
  name: string;
  status: Status;
  os: string;
  seen: string;
  cpu: number;
  memory: number;
  disk: number;
};

const NOT_ONLINE: Record<number, Status> = {
  3: "stale",
  10: "offline",
  14: "stale",
  19: "offline",
  23: "never_seen",
};

// Made-up lab. Fixed arithmetic, not random, so server and browser render the same page.
const PCS: Pc[] = Array.from({ length: 24 }, (_, i) => {
  const status = NOT_ONLINE[i] ?? "online";
  return {
    name: `lab-pc-${String(i + 1).padStart(2, "0")}`,
    status,
    os: i < 18 ? "Windows 11" : "Ubuntu 24.04",
    seen:
      status === "online"
        ? `${4 + ((i * 11) % 25)} s ago`
        : status === "stale"
          ? "4 min ago"
          : "3 h ago",
    cpu: 8 + ((i * 37) % 59),
    memory: 34 + ((i * 23) % 45),
    disk: 31 + ((i * 29) % 56),
  };
});

/** What a seat's monitor shows: live bars when online, otherwise one icon. */
function Screen({ status, bars = [40, 70, 55] }: { status: Status; bars?: number[] }) {
  return (
    <span className="lp-screen" data-status={status} aria-hidden="true">
      {status === "online" && bars.map((value, i) => <i key={i} style={{ width: `${value}%` }} />)}
      {status === "stale" && <ClockIcon />}
      {status === "offline" && <XIcon />}
      {status === "never_seen" && <PlugIcon />}
    </span>
  );
}

function PcDetails({ pc }: { pc: Pc }) {
  return (
    <>
      <div className="lp-pc-head">
        <strong>{pc.name}</strong>
        <Badge className="lp-status" data-status={pc.status}>
          {STATUS[pc.status]}
        </Badge>
      </div>
      {pc.status === "never_seen" ? (
        <p>Setup is not finished, so there is nothing to read yet.</p>
      ) : (
        <dl>
          {(["cpu", "memory", "disk"] as const).map((key) => (
            <div key={key}>
              <dt>{key === "cpu" ? "CPU" : key === "memory" ? "Memory" : "Disk"}</dt>
              <dd>{pc[key]}%</dd>
            </div>
          ))}
          <div>
            <dt>System</dt>
            <dd>{pc.os}</dd>
          </div>
          <div>
            <dt>Agent</dt>
            <dd>0.1.0</dd>
          </div>
          <div>
            <dt>Checked in</dt>
            <dd>{pc.seen}</dd>
          </div>
        </dl>
      )}
    </>
  );
}

export default function LabRoom() {
  const [filter, setFilter] = useState<Status | "">("");
  // One Tab stop for the room; arrow keys move between seats.
  const [current, setCurrent] = useState(0);
  const roomRef = useRef<HTMLDivElement>(null);

  function moveFocus(event: React.KeyboardEvent) {
    const seats = [...(roomRef.current?.querySelectorAll<HTMLButtonElement>(".lp-seat") ?? [])];
    const index = seats.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    // Seats per row depends on the screen width, so count the first row.
    const perRow = seats.filter((seat) => seat.offsetTop === seats[0].offsetTop).length;
    const target = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index + perRow,
      ArrowUp: index - perRow,
      Home: 0,
      End: seats.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    seats[target]?.focus();
  }

  return (
    <div className="lp-room">
      <ToggleGroup
        type="single"
        spacing={1}
        value={filter}
        onValueChange={(value) => setFilter(value as Status | "")}
        aria-label="Highlight PCs by status"
        className="lp-filter"
      >
        {(Object.keys(STATUS) as Status[]).map((status) => (
          <ToggleGroupItem key={status} value={status} className="lp-filter-item">
            <Screen status={status} />
            {STATUS[status]} <b>{PCS.filter((pc) => pc.status === status).length}</b>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div
        ref={roomRef}
        role="group"
        aria-label="Lab room with 24 demo PCs. Use the arrow keys to move between them."
        className="lp-seats"
        onKeyDown={moveFocus}
      >
        {PCS.map((pc, i) => (
          <Popover key={pc.name}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="lp-seat"
                tabIndex={i === current ? 0 : -1}
                onFocus={() => setCurrent(i)}
                data-dim={filter !== "" && filter !== pc.status ? "" : undefined}
                aria-label={`${pc.name}, ${STATUS[pc.status]}`}
                style={{ "--row": Math.floor(i / 6) } as React.CSSProperties}
              >
                <Screen status={pc.status} bars={[pc.cpu, pc.memory, pc.disk]} />
                <span className="lp-seat-number">{i + 1}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              className="lp-portal lp-pc"
              aria-label={`Readings from ${pc.name}`}
              sideOffset={8}
              collisionPadding={{ top: 64, bottom: 12, left: 12, right: 12 }}
            >
              <PcDetails pc={pc} />
            </PopoverContent>
          </Popover>
        ))}
      </div>

      <p className="lp-room-note">Demo data. Select a PC to see everything LabGuard reads.</p>
    </div>
  );
}
