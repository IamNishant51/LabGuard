"use client";

import { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { STATUS_LABEL as STATUS, type DeviceStatus as Status } from "../lib/status";
import { Mark, Screen } from "./Kit";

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

function PcDetails({ pc }: { pc: Pc }) {
  return (
    <>
      <div className="lp-pc-head">
        <strong>{pc.name}</strong>
        <Mark kind={pc.status} />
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

/** `children` are the page's main actions. They share a row with the status filters. */
export default function LabRoom({ children }: { children: React.ReactNode }) {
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
      <div
        ref={roomRef}
        role="group"
        aria-label="Lab room with 24 demo PCs. Use the arrow keys to move between them."
        className="lp-floor"
        onKeyDown={moveFocus}
      >
        {[0, 1, 2].map((row) => (
          <div key={row} className="lp-row" style={{ "--row": row } as React.CSSProperties}>
            {PCS.slice(row * 8, row * 8 + 8).map((pc, seat) => {
              const i = row * 8 + seat;
              return (
                <Popover key={pc.name}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="lp-seat"
                      tabIndex={i === current ? 0 : -1}
                      onFocus={() => setCurrent(i)}
                      data-dim={filter !== "" && filter !== pc.status ? "" : undefined}
                      aria-label={`${pc.name}, ${STATUS[pc.status]}`}
                    >
                      <span className="lp-machine">
                        <Screen status={pc.status} bars={[pc.cpu, pc.memory, pc.disk]} />
                        <span className="stand" />
                      </span>
                      <span className="lp-top" />
                      <span className="lp-edge">{i + 1}</span>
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
              );
            })}
          </div>
        ))}
      </div>

      <div className="lp-bar">
        <div className="lp-actions">{children}</div>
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
              <Mark kind={status} /> <b>{PCS.filter((pc) => pc.status === status).length}</b>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="lp-room-note">Demo data. Select a PC to see everything LabGuard reads.</p>
      </div>
    </div>
  );
}
