"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import SummaryStrip, { statusItems } from "../../components/SummaryStrip";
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
const REFRESH_MS = 30_000;

type StatusFilter = "" | DeviceStatus;

function statusOf(device: DeviceOut, nowMs: number): DeviceStatus {
  return deviceStatus(parseServerTime(device.last_seen_at), nowMs);
}

export default function DevicesPage() {
  return (
    <Suspense fallback={null}>
      <DevicesView />
    </Suspense>
  );
}

function DevicesView() {
  const auth = useRequireAuth();
  // The overview links here with ?status= and ?lab= already chosen.
  const params = useSearchParams();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState(params.get("lab") ?? "");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const wanted = params.get("status") ?? "";
    return wanted in STATUS_LABEL ? (wanted as DeviceStatus) : "";
  });
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<DeviceOut[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<DeviceStatus, number>>({
    online: 0,
    stale: 0,
    offline: 0,
    never_seen: 0,
  });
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
  const pollController = useRef<AbortController | null>(null);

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
      void refreshKey; // registration trigger: a new value re-runs this load
      try {
        const [labsPage, table, summary] = await Promise.all([
          api.labs(100, signal),
          api.devices(
            {
              lab_id: labId || undefined,
              q: debouncedQuery || undefined,
              is_active:
                activeFilter === "" ? undefined : activeFilter === "true",
              status: statusFilter || undefined,
              page,
              page_size: TABLE_PAGE_SIZE,
            },
            signal
          ),
          api.summary(labId || undefined, signal),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setLabs(labsPage.items);
        setRows(table.items);
        setTotal(table.total);
        setCounts({
          online: summary.devices.online,
          stale: summary.devices.stale,
          offline: summary.devices.offline,
          never_seen: summary.devices.never_seen,
        });
        setNowMs(Date.now());
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load devices.");
        setState("error");
      }
    },
    [labId, debouncedQuery, activeFilter, statusFilter, page, refreshKey]
  );

  const runLoad = useCallback(() => {
    pollController.current?.abort();
    const controller = new AbortController();
    pollController.current = controller;
    void load(controller.signal, ++requestId.current);
  }, [load]);

  useEffect(() => {
    if (auth.state !== "ok") return;
    runLoad();
    const timer = setInterval(runLoad, REFRESH_MS);
    return () => {
      requestId.current += 1;
      pollController.current?.abort();
      clearInterval(timer);
    };
  }, [auth.state, runLoad]);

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
      setRegMessage(`${created.hostname} added. Next, connect it:`);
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

  const totalPages = Math.max(1, Math.ceil(total / TABLE_PAGE_SIZE));
  const filtered =
    query !== "" || labId !== "" || activeFilter !== "" || statusFilter !== "";

  return (
    <div className="fade-in">
      <h1>Computers</h1>
      <p className="page-sub">
        Every PC added to LabGuard. The time since its last check-in decides its status.
      </p>

      {state === "loading" && (
        <div className="fade-in">
          <SkeletonCards count={3} />
          <SkeletonTable columns={6} rows={8} />
        </div>
      )}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load computers.</p>
          <p className="muted">{message}</p>
          <button type="button" className="ghost" onClick={runLoad}>
            Retry
          </button>
        </div>
      )}

      {auth.user !== null && canMutate(auth.user) && (
        <details className="panel">
          <summary>
            <strong>Add a lab computer</strong>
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
                  <Link href={`/devices/${regCreatedId}`}>open its page to get the setup key</Link>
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
          <SummaryStrip
            label="Filter computers by status"
            items={statusItems(counts)}
            active={statusFilter}
            onPick={(key) => setStatusFilter(key as StatusFilter)}
          />

          <div className="filters">
            <div className="field">
              <span>
                <label htmlFor="q">Name or label</label>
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
                <option value="">All statuses</option>
                {(Object.keys(STATUS_LABEL) as DeviceStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="active">Monitoring</label>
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

          {rows.length === 0 ? (
            <div className="panel empty">
              {filtered ? (
                <>
                  <p>No computers match these filters.</p>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setQuery("");
                      setLabId("");
                      setActiveFilter("");
                      setStatusFilter("");
                    }}
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <>
                  <p>No computers yet.</p>
                  <p className="muted">
                    {labs.length === 0
                      ? "An admin has to create a lab first, on the Admin page."
                      : "Open “Add a lab computer” above, choose a lab and type the PC's name."}
                  </p>
                </>
              )}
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
                  {rows.map((device) => {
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
                          {!device.is_active && (
                            <>
                              {" "}
                              <span className="badge badge-disabled">Disabled</span>
                            </>
                          )}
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
              Page {page} of {totalPages} · {total} computer
              {total === 1 ? "" : "s"}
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
