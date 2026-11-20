"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import { SkeletonCards, SkeletonTable } from "../../components/Skeletons";
import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowUpRightIcon,
  BuildingIcon,
  CheckCircleIcon,
  RefreshCwIcon,
  ServerIcon,
  ShieldAlertIcon,
  XCircleIcon,
} from "../../components/Icons";
import {
  ALERT_STATES,
  ApiError,
  api,
  type AlertOut,
  type IncidentOut,
  type LabOut,
  type StateCounts,
  type SummaryOut,
} from "../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  rowSpine,
  severityBadge,
  shortId,
  stateBadge,
} from "../../lib/lifecycle";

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

  const totalDevices = presence?.total ?? 0;
  const onlineDevices = presence?.online ?? 0;
  const staleDevices = presence?.stale ?? 0;
  const offlineDevices = presence?.offline ?? 0;
  const neverSeenDevices = presence?.never_seen ?? 0;

  const onlinePct = totalDevices > 0 ? Math.round((onlineDevices / totalDevices) * 100) : 0;
  const stalePct = totalDevices > 0 ? Math.round((staleDevices / totalDevices) * 100) : 0;
  const offlinePct = totalDevices > 0 ? Math.round((offlineDevices / totalDevices) * 100) : 0;
  const neverSeenPct = totalDevices > 0 ? Math.max(0, 100 - onlinePct - stalePct - offlinePct) : 0;

  return (
    <div className="fade-in">
      {/* Top Header & Actions */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "16px",
          marginBottom: "16px",
        }}
      >
        <div>
          <h1>Campus Fleet Overview</h1>
          <p className="page-sub">
            Real-time telemetry, hardware health, and policy alerts for collegiate computer labs.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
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
            <RefreshCwIcon size={14} className={refreshing ? "spin" : ""} />
            <span>{refreshing ? "Syncing…" : "Sync Now"}</span>
          </button>
        </div>
      </div>

      {/* Lab Filter Bar */}
      <div className="filters" style={{ margin: "0 0 20px" }}>
        <div className="field" style={{ minWidth: "240px" }}>
          <label htmlFor="lab" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <BuildingIcon size={14} />
            <span>Filter by Lab / Classroom</span>
          </label>
          <select id="lab" value={labId} onChange={(e) => setLabId(e.target.value)}>
            <option value="">All campus labs ({labs.length} registered)</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Primary Bento Grid: Fleet Operational Health & Incident Command */}
      <div className="bento-grid">
        {/* Bento Hero Tile: Fleet Health & Active Status (Span 8) */}
        <div className="bento-card bento-col-8">
          <div className="bento-card-header">
            <div>
              <h2 className="bento-card-title">
                <ActivityIcon size={16} />
                <span>Fleet Operational Health</span>
              </h2>
              <p className="bento-card-subtitle">
                Aggregate presence and telemetry heartbeat from monitored lab workstations
              </p>
            </div>
            <span className="badge badge-online">
              {onlinePct}% Reporting
            </span>
          </div>

          <div style={{ margin: "8px 0 16px" }}>
            <div className="bento-stat-big">
              {onlineDevices} <span style={{ fontSize: "18px", color: "var(--muted)", fontWeight: 500 }}>/ {totalDevices} Online</span>
            </div>

            {/* Proportional Multi-Segment Capacity Track */}
            <div className="multi-segment-track" title={`Online: ${onlineDevices}, Stale: ${staleDevices}, Offline: ${offlineDevices}, Never Seen: ${neverSeenDevices}`}>
              <div className="multi-segment-segment online" style={{ width: `${onlinePct}%` }} />
              <div className="multi-segment-segment stale" style={{ width: `${stalePct}%` }} />
              <div className="multi-segment-segment offline" style={{ width: `${offlinePct}%` }} />
              <div className="multi-segment-segment never_seen" style={{ width: `${neverSeenPct}%` }} />
            </div>

            {/* Breakdown Badges */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "12px", fontSize: "12px" }}>
              <span className="badge badge-online">
                ● {onlineDevices} Active ({onlinePct}%)
              </span>
              <span className="badge badge-stale">
                ▲ {staleDevices} Delayed
              </span>
              <span className="badge badge-offline">
                ■ {offlineDevices} Offline
              </span>
              <span className="badge badge-never_seen">
                ○ {neverSeenDevices} Unenrolled
              </span>
            </div>
          </div>

          <div style={{ marginTop: "auto", paddingTop: "14px", borderTop: "1px solid var(--border-subtle)" }}>
            <Link href="/devices" className="btn-primary" style={{ fontSize: "13px", padding: "6px 14px" }}>
              <span>Open Fleet Console</span>
              <ArrowUpRightIcon size={14} />
            </Link>
          </div>
        </div>

        {/* Bento Tile 2: Incident & Breach Command (Span 4) */}
        <div className="bento-card bento-col-4">
          <div className="bento-card-header">
            <div>
              <h2 className="bento-card-title">
                <ShieldAlertIcon size={16} />
                <span>Incident Command</span>
              </h2>
              <p className="bento-card-subtitle">
                Active security breaches and hardware tickets
              </p>
            </div>
            <span className={`badge ${incidentCounts.open > 0 ? "badge-severity-critical" : "badge-online"}`}>
              {incidentCounts.open} Active
            </span>
          </div>

          <div style={{ margin: "8px 0 16px" }}>
            <div className="bento-stat-big">
              {incidentCounts.open}
              <span style={{ fontSize: "15px", color: "var(--muted)", fontWeight: 500, marginLeft: "8px" }}>
                open tickets
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", margin: "14px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}>
                <span className="muted">Pending Triage Alerts</span>
                <span className="num" style={{ fontWeight: 600 }}>{alertCounts.open}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}>
                <span className="muted">Acknowledged Incidents</span>
                <span className="num" style={{ fontWeight: 600 }}>{incidentCounts.acknowledged}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}>
                <span className="muted">Resolved Incidents</span>
                <span className="num" style={{ fontWeight: 600 }}>{incidentCounts.resolved}</span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: "auto", paddingTop: "14px", borderTop: "1px solid var(--border-subtle)", display: "flex", gap: "8px" }}>
            <Link href="/incidents" className="ghost" style={{ fontSize: "13px", padding: "6px 14px", flex: 1 }}>
              <span>View Incidents</span>
              <ArrowUpRightIcon size={14} />
            </Link>
            {canMutate(auth.user) && (
              <Link href="/incidents/new" className="btn-primary" style={{ fontSize: "13px", padding: "6px 14px" }}>
                <span>+ New</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Secondary Bento Grid: 4 Metric KPI Cards */}
      <div className="bento-grid">
        <div className="bento-card bento-col-3">
          <div className="bento-card-header">
            <span className="muted" style={{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Total Fleet
            </span>
            <div className="bento-icon-badge">
              <ServerIcon size={16} />
            </div>
          </div>
          <div className="bento-stat-big num">{totalDevices}</div>
          <p className="bento-card-subtitle">All provisioned workstations</p>
        </div>

        <div className="bento-card bento-col-3">
          <div className="bento-card-header">
            <span className="muted" style={{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Online Active
            </span>
            <div className="bento-icon-badge" style={{ color: "var(--ok)", background: "var(--ok-bg)", borderColor: "var(--ok-border)" }}>
              <CheckCircleIcon size={16} />
            </div>
          </div>
          <div className="bento-stat-big num" style={{ color: "var(--ok-fg)" }}>{onlineDevices}</div>
          <p className="bento-card-subtitle">Heartbeat within ≤ 120s</p>
        </div>

        <div className="bento-card bento-col-3">
          <div className="bento-card-header">
            <span className="muted" style={{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Delayed / Stale
            </span>
            <div className="bento-icon-badge" style={{ color: "var(--warn)", background: "var(--warn-bg)", borderColor: "var(--warn-border)" }}>
              <AlertTriangleIcon size={16} />
            </div>
          </div>
          <div className="bento-stat-big num" style={{ color: "var(--warn-fg)" }}>{staleDevices}</div>
          <p className="bento-card-subtitle">No report for 120s – 600s</p>
        </div>

        <div className="bento-card bento-col-3">
          <div className="bento-card-header">
            <span className="muted" style={{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Offline Critical
            </span>
            <div className="bento-icon-badge" style={{ color: "var(--bad)", background: "var(--bad-bg)", borderColor: "var(--bad-border)" }}>
              <XCircleIcon size={16} />
            </div>
          </div>
          <div className="bento-stat-big num" style={{ color: "var(--bad-fg)" }}>{offlineDevices}</div>
          <p className="bento-card-subtitle">No report for &gt; 600s</p>
        </div>
      </div>

      {/* Tertiary Bento Grid: Recent Telemetry Alerts & Incidents Table */}
      <div className="bento-grid">
        {/* Recent Alerts (Span 7) */}
        <div className="bento-card bento-col-7">
          <div className="bento-card-header">
            <div>
              <h2 className="bento-card-title">
                <AlertTriangleIcon size={16} />
                <span>Recent Telemetry Alerts</span>
              </h2>
              <p className="bento-card-subtitle">
                Latest hardware threshold breaches and policy alerts
              </p>
            </div>
            <Link href="/alerts" className="ghost" style={{ fontSize: "12px", padding: "4px 10px" }}>
              View all ({alertCounts.open}) →
            </Link>
          </div>

          {alertState.kind === "loading" && <SkeletonTable columns={4} rows={4} />}

          {alertState.kind === "error" && (
            <div className="box" role="alert">
              <p>Could not load alert summary.</p>
              <p className="muted">{alertState.message}</p>
              <button type="button" className="ghost" onClick={retry}>Retry</button>
            </div>
          )}

          {alertState.kind === "ok" && (
            <>
              {recentAlerts.length === 0 ? (
                <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--muted)", background: "var(--inset)", borderRadius: "var(--radius)" }}>
                  <CheckCircleIcon size={24} style={{ color: "var(--ok)", margin: "0 auto 8px", display: "block" }} />
                  <p style={{ margin: 0, fontWeight: 500 }}>No active alerts in this scope.</p>
                  <p style={{ margin: "4px 0 0", fontSize: "12px" }}>All workstation metrics within normal operating bounds.</p>
                </div>
              ) : (
                <div className="table-wrap" style={{ margin: 0 }}>
                  <table className="grid">
                    <thead>
                      <tr>
                        <th scope="col">State</th>
                        <th scope="col">Severity</th>
                        <th scope="col">Rule</th>
                        <th scope="col">Value</th>
                        <th scope="col">Triggered</th>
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
            </>
          )}
        </div>

        {/* Active Incidents (Span 5) */}
        <div className="bento-card bento-col-5">
          <div className="bento-card-header">
            <div>
              <h2 className="bento-card-title">
                <ShieldAlertIcon size={16} />
                <span>Active Incidents Log</span>
              </h2>
              <p className="bento-card-subtitle">
                Security actions, outages, and assigned staff reviews
              </p>
            </div>
            <Link href="/incidents" className="ghost" style={{ fontSize: "12px", padding: "4px 10px" }}>
              View all →
            </Link>
          </div>

          {incidentState.kind === "loading" && <SkeletonTable columns={3} rows={4} />}

          {incidentState.kind === "error" && (
            <div className="box" role="alert">
              <p>Could not load incident summary.</p>
              <p className="muted">{incidentState.message}</p>
              <button type="button" className="ghost" onClick={retry}>Retry</button>
            </div>
          )}

          {incidentState.kind === "ok" && (
            <>
              {recentIncidents.length === 0 ? (
                <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--muted)", background: "var(--inset)", borderRadius: "var(--radius)" }}>
                  <CheckCircleIcon size={24} style={{ color: "var(--ok)", margin: "0 auto 8px", display: "block" }} />
                  <p style={{ margin: 0, fontWeight: 500 }}>No incidents open in this scope.</p>
                  <p style={{ margin: "4px 0 0", fontSize: "12px" }}>All lab systems operational without open security tickets.</p>
                </div>
              ) : (
                <div className="table-wrap" style={{ margin: 0 }}>
                  <table className="grid">
                    <thead>
                      <tr>
                        <th scope="col">Title</th>
                        <th scope="col">Severity</th>
                        <th scope="col">State</th>
                        <th scope="col">Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentIncidents.map((incident) => (
                        <tr key={incident.id} className={rowSpine(incident.state)}>
                          <td>
                            <Link href={`/incidents/${incident.id}`} style={{ fontWeight: 500 }}>
                              {incident.title}
                            </Link>
                          </td>
                          <td>
                            <span className={severityBadge(incident.severity)}>
                              {SEVERITY_LABEL[incident.severity] ?? incident.severity}
                            </span>
                          </td>
                          <td>
                            <span className={stateBadge(incident.state)}>
                              {STATE_LABEL[incident.state] ?? incident.state}
                            </span>
                          </td>
                          <td style={{ fontSize: "12px" }}>{formatTime(incident.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Quick Access Footer */}
      <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
        <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
          LabGuard Collegiate Operations · Built for Academic Computing Labs
        </p>
        <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
          <Link href="/devices">Devices Console</Link>
          {" · "}
          <Link href="/reports">Fleet Reports</Link>
          {" · "}
          <Link href="/health">Health Diagnostics</Link>
        </p>
      </div>
    </div>
  );
}
