"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequireAuth } from "../components/TopBar";
import { SkeletonCards, SkeletonTable } from "../components/Skeletons";
import {
  ALERT_STATES,
  ApiError,
  api,
  type AlertOut,
  type IncidentOut,
  type LabOut,
  type StateCounts,
  type SummaryOut,
} from "../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  rowSpine,
  severityBadge,
  shortId,
  stateBadge,
} from "../lib/lifecycle";

const REFRESH_MS = 30_000;
const RECENT_PAGE_SIZE = 5;

function formatTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

type SectionState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "error"; message: string };

export default function Home() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState("");

  const emptyCounts: StateCounts = { open: 0, acknowledged: 0, resolved: 0 };
  const [alertCounts, setAlertCounts] = useState<StateCounts>(emptyCounts);
  const [recentAlerts, setRecentAlerts] = useState<AlertOut[]>([]);
  const [alertState, setAlertState] = useState<SectionState>({ kind: "loading" });

  const [incidentCounts, setIncidentCounts] = useState<StateCounts>(emptyCounts);
  const [recentIncidents, setRecentIncidents] = useState<IncidentOut[]>([]);
  const [incidentState, setIncidentState] = useState<SectionState>({ kind: "loading" });

  const [presence, setPresence] = useState<SummaryOut["devices"] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const requestId = useRef(0);
  const busy = useRef(false);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      if (busy.current) return;
      busy.current = true;
      setRefreshing(true);
      try {
        // Lab list is a nicety; a failure must not hide alert/incident sections.
        try {
          const labsPage = await api.labs(100, signal);
          if (requestId.current === myId && !signal.aborted) setLabs(labsPage.items);
        } catch {
          // Reported via the section loads below when relevant; ignore here.
        }
        const lab = labId || undefined;
        const scope = lab ? { lab_id: lab } : {};
        // ponytail: one summary request for exact server counts plus two
        // bounded recents (newest-first, 5 each). Three requests total per
        // cycle instead of nine; alert/incident groups stay independent so
        // one failure never hides the other section.
        const [summaryResult, alertResult, incidentResult] = await Promise.all([
          api.summary(lab, signal).then(
            (v) => ({ ok: true as const, v }),
            (e: unknown) => ({ ok: false as const, e })
          ),
          api.alerts({ ...scope, page: 1, page_size: RECENT_PAGE_SIZE }, signal).then(
            (v) => ({ ok: true as const, v }),
            (e: unknown) => ({ ok: false as const, e })
          ),
          api.incidents({ ...scope, page: 1, page_size: RECENT_PAGE_SIZE }, signal).then(
            (v) => ({ ok: true as const, v }),
            (e: unknown) => ({ ok: false as const, e })
          ),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        if (summaryResult.ok) {
          setAlertCounts(summaryResult.v.alerts);
          setIncidentCounts(summaryResult.v.incidents);
          setPresence(summaryResult.v.devices);
        } else {
          const e = summaryResult.e;
          if (!(e instanceof DOMException && e.name === "AbortError")) {
            if (e instanceof ApiError && e.unauthenticated) return; // auth gate redirects
            const message = e instanceof Error ? e.message : "Failed to load summary.";
            setAlertState({ kind: "error", message });
            setIncidentState({ kind: "error", message });
            return;
          }
        }
        if (alertResult.ok) {
          setRecentAlerts(alertResult.v.items);
          setAlertState({ kind: "ok" });
        } else {
          const e = alertResult.e;
          if (e instanceof DOMException && e.name === "AbortError") return;
          if (e instanceof ApiError && e.unauthenticated) return; // auth gate redirects
          setAlertState({
            kind: "error",
            message: e instanceof Error ? e.message : "Failed to load alerts.",
          });
        }
        if (incidentResult.ok) {
          setRecentIncidents(incidentResult.v.items);
          setIncidentState({ kind: "ok" });
        } else {
          const e = incidentResult.e;
          if (e instanceof DOMException && e.name === "AbortError") return;
          if (e instanceof ApiError && e.unauthenticated) return; // auth gate redirects
          setIncidentState({
            kind: "error",
            message: e instanceof Error ? e.message : "Failed to load incidents.",
          });
        }
      } finally {
        busy.current = false;
        setRefreshing(false);
      }
    },
    [labId]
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

  if (auth.state === "loading") {
    return (
      <div className="fade-in">
        <SkeletonCards count={4} />
        <SkeletonTable columns={5} rows={4} />
      </div>
    );
  }
  if (auth.state === "denied") return <p className="muted">Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );

  const retry = () => {
    const ctrl = new AbortController();
    void load(ctrl.signal, ++requestId.current);
  };

  return (
    <div className="fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "4px" }}>
        <div>
          <h1>Campus Fleet Overview</h1>
          <p className="page-sub">
            Central operations console for collegiate computer labs. Real-time telemetry, hardware health, and policy alerts.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "4px" }}>
          <span className="badge badge-online">
            <span className="pulse-dot" /> Live Telemetry
          </span>
          <button
            type="button"
            className="ghost"
            onClick={retry}
            disabled={refreshing}
            title="Sync fleet metrics immediately"
          >
            <span className={refreshing ? "spin" : ""} style={{ display: "inline-block" }}>↻</span> {refreshing ? "Syncing…" : "Sync Now"}
          </button>
        </div>
      </div>

      <div className="filters">
        <div className="field">
          <span>
            <label htmlFor="lab">Filter by Lab / Classroom</label>
          </span>
          <select id="lab" value={labId} onChange={(e) => setLabId(e.target.value)}>
            <option value="">All campus labs</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <h2>Device Presence Status</h2>
      {presence === null && alertState.kind === "loading" && <SkeletonCards count={5} />}
      {presence !== null && (
        <div className="summary-row" aria-label="Device presence summary">
          {(
            [
              ["total", "Total Fleet", ""],
              ["online", "Online & Active", "cue-ok"],
              ["stale", "Delayed / Stale", "cue-warn"],
              ["offline", "Offline Workstations", "cue-bad"],
              ["never_seen", "Unenrolled / Never Seen", ""],
            ] as const
          ).map(([key, label, cue]) => (
            <div className={`summary-cell ${cue}`} key={key}>
              <div className="count num">{presence[key]}</div>
              <div className="label">{label}</div>
            </div>
          ))}
        </div>
      )}

      <h2>Alert Summary & Recent Breaches</h2>
      {alertState.kind === "loading" && (
        <>
          <SkeletonCards count={3} />
          <SkeletonTable columns={5} rows={4} />
        </>
      )}
      {alertState.kind === "error" && (
        <div className="box" role="alert">
          <p>Could not load alert summary.</p>
          <p className="muted">{alertState.message}</p>
          <button type="button" className="ghost" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {alertState.kind === "ok" && (
        <>
          <div className="summary-row" aria-label="Alert state summary">
            {ALERT_STATES.map((s) => (
              <div className="summary-cell" key={s}>
                <div className="count num">{alertCounts[s]}</div>
                <div className="label">{STATE_LABEL[s]}</div>
              </div>
            ))}
          </div>
          {recentAlerts.length === 0 ? (
            <div className="panel">
              <p>No alerts in this scope.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">State</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Rule</th>
                    <th scope="col">Triggered</th>
                    <th scope="col">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {recentAlerts.map((alert) => (
                    <tr key={alert.id} className={rowSpine(alert.state)}>
                      <td>
                        <span className={stateBadge(alert.state)}>
                          {STATE_LABEL[alert.state] ?? alert.state}
                        </span>
                      </td>
                      <td>
                        <span className={severityBadge(alert.severity)}>
                          {SEVERITY_LABEL[alert.severity] ?? alert.severity}
                        </span>
                      </td>
                      <td className="mono">{shortId(alert.rule_id)}</td>
                      <td className="num">
                        {alert.triggered_value === null ? "—" : alert.triggered_value}
                      </td>
                      <td>
                        <Link href={`/alerts/${alert.id}`}>{formatTime(alert.opened_at)}</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ marginTop: "12px" }}>
            <Link href="/alerts">View all alerts →</Link>
          </p>
        </>
      )}

      <h2>Active Incidents Log</h2>
      {incidentState.kind === "loading" && (
        <>
          <SkeletonCards count={3} />
          <SkeletonTable columns={5} rows={4} />
        </>
      )}
      {incidentState.kind === "error" && (
        <div className="box" role="alert">
          <p>Could not load incident summary.</p>
          <p className="muted">{incidentState.message}</p>
          <button type="button" className="ghost" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {incidentState.kind === "ok" && (
        <>
          <div className="summary-row" aria-label="Incident state summary">
            {ALERT_STATES.map((s) => (
              <div className="summary-cell" key={s}>
                <div className="count num">{incidentCounts[s]}</div>
                <div className="label">{STATE_LABEL[s]}</div>
              </div>
            ))}
          </div>
          {recentIncidents.length === 0 ? (
            <div className="panel">
              <p>No incidents in this scope.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">State</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Alerts</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {recentIncidents.map((incident) => (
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
                      <td className="num">{incident.alert_count}</td>
                      <td>{formatTime(incident.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ marginTop: "12px" }}>
            <Link href="/incidents">View all incidents →</Link>
            {canMutate(auth.user) && (
              <>
                {" · "}
                <Link href="/incidents/new">Create incident</Link>
              </>
            )}
          </p>
        </>
      )}

      <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
        <p className="muted" style={{ fontSize: "13px" }}>
          <Link href="/devices">Open the device console</Link>
          {" · "}
          <Link href="/reports">Download fleet reports</Link>
          {" · "}
          <Link href="/health">API health diagnostics</Link>
        </p>
      </div>
    </div>
  );
}
