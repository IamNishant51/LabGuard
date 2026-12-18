"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import { SkeletonCards, SkeletonTable } from "../../components/Skeletons";
import {
  ApiError,
  ageString,
  api,
  parseServerTime,
  type DeviceOut,
  type LabOut,
} from "../../lib/api";
import { STATUS_LABEL, deviceStatus, type DeviceStatus } from "../../lib/status";
import { canMutate, rowSpine } from "../../lib/lifecycle";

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
  const [refreshKey, setRefreshKey] = useState(0);

  // M9 registration form (server enforces lab-manager rights).
  const [regLabId, setRegLabId] = useState("");
  const [regHostname, setRegHostname] = useState("");
  const [regDisplayName, setRegDisplayName] = useState("");
  const [regError, setRegError] = useState("");
  const [regMessage, setRegMessage] = useState("");
  const [regCreatedId, setRegCreatedId] = useState("");
  const [registering, setRegistering] = useState(false);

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
      void refreshKey; // registration trigger: a new value re-runs this load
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
    [labId, debouncedQuery, activeFilter, page, refreshKey]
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

  async function registerDevice(event: React.FormEvent) {
    event.preventDefault();
    setRegError("");
    setRegMessage("");
    setRegCreatedId("");
    if (regLabId === "") {
      setRegError("Choose a lab.");
      return;
    }
    setRegistering(true);
    try {
      const created = await api.createDevice({
        lab_id: regLabId,
        hostname: regHostname,
        display_name: regDisplayName.trim() === "" ? undefined : regDisplayName,
      });
      setRegHostname("");
      setRegDisplayName("");
      setRegCreatedId(created.id);
      setRegMessage(`Registered ${created.hostname}. Issue its enrollment token next.`);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : "Could not register the device.");
    } finally {
      setRegistering(false);
    }
  }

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
    <div className="fade-in">
      <h1>Lab Computers</h1>
      <p className="page-sub">
        All computers registered for monitoring. Status is based on each PC&apos;s last check-in
        (Online within 2 min, Delayed 2–10 min, Offline over 10 min).
      </p>

      {state === "loading" && (
        <div className="fade-in">
          <SkeletonCards count={3} />
          <SkeletonTable columns={6} rows={8} />
        </div>
      )}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load devices.</p>
          <p className="muted">{message}</p>
        </div>
      )}

      {auth.user !== null && canMutate(auth.user) && (
        <details className="panel">
          <summary>
            <strong>+ Add a Lab Computer</strong>
          </summary>
          <p className="muted">
            Step 1: Choose the lab and enter the computer&apos;s name (run <code>hostname</code> in
            Command Prompt or Terminal to check it). Step 2: Open the computer from the list below
            to get its setup command.
          </p>
          {regError !== "" && (
            <div className="box" role="alert">
              <p>{regError}</p>
            </div>
          )}
          {regMessage !== "" && (
            <div className="box" role="status">
              <p>
                {regMessage}{" "}
                {regCreatedId !== "" && (
                  <Link href={`/devices/${regCreatedId}`}>Open computer &amp; get setup key →</Link>
                )}
              </p>
            </div>
          )}
          <form className="filters" onSubmit={(e) => void registerDevice(e)}>
            <div className="field">
              <label htmlFor="reg-lab">Lab</label>
              <select
                id="reg-lab"
                value={regLabId}
                onChange={(e) => setRegLabId(e.target.value)}
                required
              >
                <option value="">Choose a lab…</option>
                {labs.map((lab) => (
                  <option key={lab.id} value={lab.id}>
                    {lab.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="reg-hostname">Computer Name (Hostname)</label>
              <input
                id="reg-hostname"
                type="text"
                maxLength={255}
                placeholder="lab1-pc-01"
                value={regHostname}
                onChange={(e) => setRegHostname(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="reg-display">Friendly Label (optional)</label>
              <input
                id="reg-display"
                type="text"
                maxLength={255}
                placeholder="Front Row Seat 1"
                value={regDisplayName}
                onChange={(e) => setRegDisplayName(e.target.value)}
              />
            </div>
            <button type="submit" className="primary" disabled={registering}>
              {registering ? "Adding…" : "Add Computer"}
            </button>
          </form>
        </details>
      )}

      {state === "ok" && (
        <>
          <div className="summary-row" aria-label="Device status summary">
            <div className="summary-cell">
              <div className="count num">{inventoryTotal}</div>
              <div className="label">Total computers</div>
            </div>
            <div className="summary-cell cue-ok">
              <div className="count num">{counts.online}</div>
              <div className="label">Online</div>
            </div>
            <div className="summary-cell cue-warn">
              <div className="count num">{counts.stale + counts.offline}</div>
              <div className="label">Delayed / Offline</div>
            </div>
            <div className="summary-cell">
              <div className="count num">{counts.never_seen}</div>
              <div className="label">Not connected</div>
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
                <label htmlFor="q">Search computer</label>
              </span>
              <input
                id="q"
                type="text"
                placeholder="e.g. lab1-pc-01"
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
                <label htmlFor="active">Account State</label>
              </span>
              <select
                id="active"
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value as "" | "true" | "false")}
              >
                <option value="">Enabled &amp; disabled</option>
                <option value="true">Enabled only</option>
                <option value="false">Disabled only</option>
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
            <div className="panel">
              <p>No devices match these filters.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Computer</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Operating System</th>
                    <th scope="col">Agent</th>
                    <th scope="col">Last check-in</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((device) => {
                    const status = statusOf(device, nowMs);
                    return (
                      <tr key={device.id} className={rowSpine(status)}>
                        <td className="mono">
                          <Link href={`/devices/${device.id}`} style={{ fontWeight: 600 }}>{device.hostname}</Link>
                          {device.display_name && (
                            <span className="muted"> · {device.display_name}</span>
                          )}
                        </td>
                        <td>{labName(device.lab_id)}</td>
                        <td>
                          {device.platform ? (
                            <span className="platform-tag">{device.platform}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="mono">{device.agent_version ?? "—"}</td>
                        <td className="num">
                          {ageString(parseServerTime(device.last_seen_at), nowMs)}
                        </td>
                        <td>
                          <span className={`badge badge-${status}`}>
                            {status === "online" && <span className="pulse-dot" />}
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
    </div>
  );
}
