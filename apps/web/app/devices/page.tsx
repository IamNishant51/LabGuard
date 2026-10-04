"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import {
  ApiError,
  ageString,
  api,
  parseServerTime,
  type DeviceOut,
  type LabOut,
} from "../../lib/api";
import { STATUS_LABEL, deviceStatus, type DeviceStatus } from "../../lib/status";

const TABLE_PAGE_SIZE = 25;
const INVENTORY_PAGE_SIZE = 100;
/** Client-side status inventory is bounded; larger fleets need a server
 *  counts endpoint (documented in ADR-010). */
const INVENTORY_CAP = 2000;
const REFRESH_MS = 30_000;

type StatusFilter = "all" | DeviceStatus;

function statusOf(device: DeviceOut, nowMs: number): DeviceStatus {
  return deviceStatus(parseServerTime(device.last_seen_at), nowMs);
}

export default function DevicesPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<DeviceOut[]>([]);
  const [total, setTotal] = useState(0);
  const [inventory, setInventory] = useState<DeviceOut[]>([]);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, labId, activeFilter, statusFilter]);

  const labName = useMemo(() => {
    const map = new Map(labs.map((lab) => [lab.id, lab.name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [labs]);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const [labsPage, table] = await Promise.all([
          api.labs(100, signal),
          api.devices(
            {
              lab_id: labId || undefined,
              q: debouncedQuery || undefined,
              is_active:
                activeFilter === "" ? undefined : activeFilter === "true",
              page,
              page_size: TABLE_PAGE_SIZE,
            },
            signal
          ),
        ]);
        // Bounded inventory for presence counts (same lab/active scope).
        const collected: DeviceOut[] = [];
        let invTotal = 0;
        let invPage = 1;
        for (;;) {
          const chunk = await api.devices(
            {
              lab_id: labId || undefined,
              is_active:
                activeFilter === "" ? undefined : activeFilter === "true",
              page: invPage,
              page_size: INVENTORY_PAGE_SIZE,
            },
            signal
          );
          invTotal = chunk.total;
          collected.push(...chunk.items);
          if (
            collected.length >= chunk.total ||
            collected.length >= INVENTORY_CAP ||
            chunk.items.length === 0
          ) {
            break;
          }
          invPage += 1;
        }
        if (requestId.current !== myId || signal.aborted) return;
        setLabs(labsPage.items);
        setRows(table.items);
        setTotal(table.total);
        setInventory(collected.slice(0, INVENTORY_CAP));
        setInventoryTotal(invTotal);
        setNowMs(Date.now());
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load devices.");
        setState("error");
      } finally {
        busy.current = false;
      }
    },
    [labId, debouncedQuery, activeFilter, page]
  );

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const myId = ++requestId.current;
    void load(controller.signal, myId);
    const timer = setInterval(() => {
      const ctrl = new AbortController();
      void load(ctrl.signal, requestId.current);
    }, REFRESH_MS);
    return () => {
      requestId.current += 1;
      controller.abort();
      clearInterval(timer);
    };
  }, [auth.state, load]);

  const counts = useMemo(() => {
    const tally: Record<DeviceStatus, number> = {
      online: 0,
      stale: 0,
      offline: 0,
      never_seen: 0,
    };
    for (const device of inventory) tally[statusOf(device, nowMs)] += 1;
    return tally;
  }, [inventory, nowMs]);

  const statusRows = useMemo(() => {
    if (statusFilter === "all") return null;
    const needle = debouncedQuery.toLowerCase();
    return inventory.filter((device) => {
      if (statusOf(device, nowMs) !== statusFilter) return false;
      if (
        needle &&
        !device.hostname.toLowerCase().includes(needle) &&
        !(device.display_name ?? "").toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [statusFilter, inventory, nowMs, debouncedQuery]);

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );

  const visibleRows = statusRows ?? rows;
  const visibleTotal = statusRows ? statusRows.length : total;
  const totalPages = Math.max(1, Math.ceil(visibleTotal / TABLE_PAGE_SIZE));
  const pageRows = statusRows
    ? statusRows.slice((page - 1) * TABLE_PAGE_SIZE, page * TABLE_PAGE_SIZE)
    : visibleRows;

  return (
    <>
      <h1>Devices</h1>
      <p className="page-sub">
        Every device your account may see. Status is computed from the
        server-recorded last heartbeat (online ≤120s, stale ≤600s).
      </p>

      {state === "loading" && <p>Loading devices…</p>}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load devices.</p>
          <p className="muted">{message}</p>
        </div>
      )}
      {state === "ok" && (
        <>
          <div className="summary-row" aria-label="Device status summary">
            <div className="summary-cell">
              <div className="count num">{inventoryTotal}</div>
              <div className="label">Visible devices</div>
            </div>
            <div className="summary-cell">
              <div className="count num">{counts.online}</div>
              <div className="label">Online</div>
            </div>
            <div className="summary-cell">
              <div className="count num">{counts.stale + counts.offline}</div>
              <div className="label">Stale / offline</div>
            </div>
            <div className="summary-cell">
              <div className="count num">{counts.never_seen}</div>
              <div className="label">Never seen</div>
            </div>
          </div>
          {inventoryTotal > INVENTORY_CAP && (
            <p className="muted">
              Fleet exceeds the {INVENTORY_CAP}-device client inventory cap;
              counts cover the first {INVENTORY_CAP} of {inventoryTotal}. A
              server-side counts endpoint would remove this limit.
            </p>
          )}

          <div className="filters">
            <div className="field">
              <span>
                <label htmlFor="q">Search hostname</label>
              </span>
              <input
                id="q"
                type="text"
                placeholder="e.g. lab-pc-01"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="field">
              <span>
                <label htmlFor="lab">Lab</label>
              </span>
              <select id="lab" value={labId} onChange={(e) => setLabId(e.target.value)}>
                <option value="">All labs</option>
                {labs.map((lab) => (
                  <option key={lab.id} value={lab.id}>
                    {lab.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="status">Status</label>
              </span>
              <select
                id="status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              >
                <option value="all">All statuses</option>
                {(Object.keys(STATUS_LABEL) as DeviceStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="active">Active</label>
              </span>
              <select
                id="active"
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value as "" | "true" | "false")}
              >
                <option value="">Active + inactive</option>
                <option value="true">Active only</option>
                <option value="false">Inactive only</option>
              </select>
            </div>
          </div>

          {statusFilter !== "all" && (
            <p className="muted">
              Status filtering runs over the loaded inventory of{" "}
              {inventory.length} devices; other filters stay server-side.
            </p>
          )}

          {pageRows.length === 0 ? (
            <div className="box">
              <p>No devices match these filters.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Hostname</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Platform</th>
                    <th scope="col">Agent</th>
                    <th scope="col">Last heartbeat</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((device) => {
                    const status = statusOf(device, nowMs);
                    return (
                      <tr key={device.id}>
                        <td>
                          <Link href={`/devices/${device.id}`}>{device.hostname}</Link>
                          {device.display_name && (
                            <span className="muted"> · {device.display_name}</span>
                          )}
                        </td>
                        <td>{labName(device.lab_id)}</td>
                        <td>{device.platform ?? "—"}</td>
                        <td>{device.agent_version ?? "—"}</td>
                        <td className="num">
                          {ageString(parseServerTime(device.last_seen_at), nowMs)}
                        </td>
                        <td>
                          <span className={`badge badge-${status}`}>
                            {STATUS_LABEL[status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="pager">
            <button
              type="button"
              className="ghost"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages} · {visibleTotal} device
              {visibleTotal === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className="ghost"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}
