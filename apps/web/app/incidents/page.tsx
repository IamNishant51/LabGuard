"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import { SkeletonCards, SkeletonTable } from "../../components/Skeletons";
import {
  ALERT_STATES,
  ApiError,
  SEVERITIES,
  api,
  type DeviceOut,
  type IncidentOut,
  type LabOut,
} from "../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  rowSpine,
  severityBadge,
  stateBadge,
} from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;
const REFRESH_MS = 30_000;

function formatTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

export default function IncidentsPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [labId, setLabId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<IncidentOut[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [labId, deviceId, stateFilter, severityFilter]);

  const scope = useMemo(
    () => ({
      lab_id: labId || undefined,
      device_id: deviceId || undefined,
      severity: severityFilter || undefined,
    }),
    [labId, deviceId, severityFilter]
  );

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const wanted = labId || undefined;
    Promise.all([
      api.labs(100, controller.signal),
      api.devices({ lab_id: wanted, page: 1, page_size: NAME_PAGE_SIZE }, controller.signal),
    ])
      .then(([labsPage, devicesPage]) => {
        if (controller.signal.aborted) return;
        setLabs(labsPage.items);
        setDevices(devicesPage.items);
      })
      .catch(() => {
        // Name maps are a nicety; the table load below reports real errors.
      });
    return () => controller.abort();
  }, [auth.state, labId]);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const [table, ...perState] = await Promise.all([
          api.incidents(
            { ...scope, state: stateFilter || undefined, page, page_size: TABLE_PAGE_SIZE },
            signal
          ),
          ...ALERT_STATES.map((s) =>
            api.incidents({ ...scope, state: s, page: 1, page_size: 1 }, signal)
          ),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setRows(table.items);
        setTotal(table.total);
        setCounts(Object.fromEntries(ALERT_STATES.map((s, i) => [s, perState[i].total])));
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load incidents.");
        setState("error");
      } finally {
        busy.current = false;
      }
    },
    [scope, stateFilter, page]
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

  const labName = useMemo(() => {
    const map = new Map(labs.map((l) => [l.id, l.name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [labs]);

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
  const filtered = labId !== "" || deviceId !== "" || stateFilter !== "" || severityFilter !== "";

  return (
    <div className="fade-in">
      <h1>Incidents (Problem Tickets)</h1>
      <p className="page-sub">
        Group related alerts into a problem ticket to track what happened and record how it was fixed.
      </p>

      {state === "loading" && (
        <div className="fade-in">
          <SkeletonCards count={3} />
          <SkeletonTable columns={6} rows={8} />
        </div>
      )}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load incidents.</p>
          <p className="muted">{message}</p>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              const ctrl = new AbortController();
              void load(ctrl.signal, ++requestId.current);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {state === "ok" && (
        <>
          <div className="summary-row" aria-label="Incident state summary">
            {ALERT_STATES.map((s) => (
              <div className="summary-cell" key={s}>
                <div className="count num">{counts[s] ?? 0}</div>
                <div className="label">{STATE_LABEL[s]}</div>
              </div>
            ))}
          </div>

          {canMutate(auth.user) && (
            <div style={{ margin: "12px 0" }}>
              <Link href="/incidents/new" className="btn-primary">
                + Create New Ticket
              </Link>
            </div>
          )}

          <div className="filters">
            <div className="field">
              <span>
                <label htmlFor="lab">Lab</label>
              </span>
              <select
                id="lab"
                value={labId}
                onChange={(e) => {
                  setLabId(e.target.value);
                  setDeviceId("");
                }}
              >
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
                <label htmlFor="device">Device</label>
              </span>
              <select id="device" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">All devices</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.hostname}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="incident-state">State</label>
              </span>
              <select
                id="incident-state"
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
              >
                <option value="">All states</option>
                {ALERT_STATES.map((s) => (
                  <option key={s} value={s}>
                    {STATE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="severity">Severity</label>
              </span>
              <select
                id="severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="">All severities</option>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="panel">
              <p>{filtered ? "No incidents match these filters." : "No incidents exist."}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">State</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Alerts</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((incident) => (
                    <tr key={incident.id} className={rowSpine(incident.state)}>
                      <td>
                        <Link href={`/incidents/${incident.id}`}>{incident.title}</Link>
                      </td>
                      <td>
                        <span className={stateBadge(incident.state)}>
                          {STATE_LABEL[incident.state] ?? incident.state}
                        </span>
                      </td>
                      <td>
                        <span className={severityBadge(incident.severity)}>
                          {SEVERITY_LABEL[incident.severity] ?? incident.severity}
                        </span>
                      </td>
                      <td>{labName(incident.lab_id)}</td>
                      <td className="num">{incident.alert_count}</td>
                      <td>{formatTime(incident.created_at)}</td>
                    </tr>
                  ))}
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
              Page {page} of {totalPages} · {total} incident{total === 1 ? "" : "s"}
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
