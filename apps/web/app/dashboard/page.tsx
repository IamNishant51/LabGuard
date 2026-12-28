"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import { SkeletonCards, SkeletonTable } from "../../components/Skeletons";
import SummaryStrip, { statusItems } from "../../components/SummaryStrip";
import { RefreshCwIcon } from "../../components/Icons";
import {
  ApiError,
  api,
  type AlertOut,
  type AlertRuleOut,
  type DeviceOut,
  type IncidentOut,
  type LabOut,
  type StateCounts,
  type SummaryOut,
  formatTime,
} from "../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  formatReading,
  rowSpine,
  severityBadge,
  shortId,
  stateBadge,
} from "../../lib/lifecycle";

const REFRESH_MS = 30_000;
const RECENT_PAGE_SIZE = 5;

type SectionState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "error"; message: string };

export default function Home() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [rules, setRules] = useState<AlertRuleOut[]>([]);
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
  const pollController = useRef<AbortController | null>(null);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      setRefreshing(true);
      try {
        const lab = labId || undefined;
        const scope = lab ? { lab_id: lab } : {};
        // Lookup maps (labs/devices/rules) are a nicety; failure must not hide alerts/incidents.
        try {
          const [labsPage, devicesPage, rulesPage] = await Promise.all([
            api.labs(100, signal),
            api.devices({ ...scope, page: 1, page_size: 100 }, signal),
            api.alertRules({ ...scope, page: 1, page_size: 100 }, signal),
          ]);
          if (requestId.current === myId && !signal.aborted) {
            setLabs(labsPage.items);
            setDevices(devicesPage.items);
            setRules(rulesPage.items);
          }
        } catch {
          // Reported via the section loads below when relevant; ignore here.
        }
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
        if (requestId.current === myId) setRefreshing(false);
      }
    },
    [labId]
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
    runLoad();
  };

  const total = presence?.total ?? 0;
  const deviceNameById = new Map(devices.map((d) => [d.id, d.hostname]));
  const ruleById = new Map(rules.map((r) => [r.id, r]));

  return (
    <div className="fade-in">
      <div className="page-head">
        <div>
          <h1>Lab overview</h1>
          <p className="page-sub">
            {presence === null
              ? "Checking computers…"
              : `${presence.online} of ${total} computers online. This page updates every 30 seconds.`}
          </p>
        </div>
        <div className="row-actions">
          <select aria-label="Show lab" value={labId} onChange={(e) => setLabId(e.target.value)}>
            <option value="">All labs</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
          <button type="button" className="ghost" onClick={runLoad} disabled={refreshing}>
            <RefreshCwIcon size={14} className={refreshing ? "spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {presence === null ? (
        alertState.kind === "loading" && <SkeletonCards count={4} />
      ) : total === 0 ? (
        <div className="panel empty">
          <p>No computers yet.</p>
          <p className="muted">
            Add each lab PC, then run its setup command on that PC. Its status and readings show up
            here within 30 seconds.
          </p>
          <div className="row-actions">
            <Link href="/devices" className="btn-primary">
              Go to Computers
            </Link>
            <Link href="/guide" className="ghost">
              Read the help guide
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="multi-segment-track" aria-hidden="true">
            {(["online", "stale", "offline", "never_seen"] as const).map((key) => (
              <div
                key={key}
                className={`multi-segment-segment ${key}`}
                style={{ width: `${(presence[key] / total) * 100}%` }}
              />
            ))}
          </div>
          <SummaryStrip
            label="Computers by status"
            items={statusItems(presence)}
            href={(key) => `/devices?status=${key}${labId ? `&lab=${labId}` : ""}`}
          />
        </>
      )}

      <div className="columns">
        <section aria-labelledby="alerts-heading">
          <div className="section-head">
            <h2 id="alerts-heading">
              Recent alerts <span className="muted">({alertCounts.open} open)</span>
            </h2>
            <Link href="/alerts">All alerts</Link>
          </div>
          {alertState.kind === "loading" && <SkeletonTable columns={4} rows={4} />}
          {alertState.kind === "error" && (
            <div className="box" role="alert">
              <p>Could not load alerts.</p>
              <p className="muted">{alertState.message}</p>
              <button type="button" className="ghost" onClick={runLoad}>
                Retry
              </button>
            </div>
          )}
          {alertState.kind === "ok" &&
            (recentAlerts.length === 0 ? (
              <div className="panel empty">
                <p>No alerts so far.</p>
                <p className="muted">
                  An alert appears when a computer crosses a limit set in{" "}
                  <Link href="/alert-rules">Alert rules</Link>.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="grid">
                  <thead>
                    <tr>
                      <th scope="col">State</th>
                      <th scope="col">Computer</th>
                      <th scope="col">Rule</th>
                      <th scope="col">Reading</th>
                      <th scope="col">Opened</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentAlerts.map((alert) => {
                      const rule = ruleById.get(alert.rule_id);
                      return (
                        <tr key={alert.id} className={rowSpine(alert.state)}>
                          <td>
                            <span className={stateBadge(alert.state)}>
                              {STATE_LABEL[alert.state] ?? alert.state}
                            </span>
                          </td>
                          <td className="mono">
                            <Link href={`/devices/${alert.device_id}`}>
                              {deviceNameById.get(alert.device_id) ?? shortId(alert.device_id)}
                            </Link>
                          </td>
                          <td className="wrap">{rule?.name ?? shortId(alert.rule_id)}</td>
                          <td className="num">{formatReading(alert.triggered_value, rule?.metric)}</td>
                          <td>
                            <Link href={`/alerts/${alert.id}`}>{formatTime(alert.opened_at)}</Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
        </section>

        <section aria-labelledby="incidents-heading">
          <div className="section-head">
            <h2 id="incidents-heading">
              Recent incidents <span className="muted">({incidentCounts.open} open)</span>
            </h2>
            <span>
              {canMutate(auth.user) && (
                <>
                  <Link href="/incidents/new">New incident</Link>
                  <span className="muted"> · </span>
                </>
              )}
              <Link href="/incidents">All incidents</Link>
            </span>
          </div>
          {incidentState.kind === "loading" && <SkeletonTable columns={3} rows={4} />}
          {incidentState.kind === "error" && (
            <div className="box" role="alert">
              <p>Could not load incidents.</p>
              <p className="muted">{incidentState.message}</p>
              <button type="button" className="ghost" onClick={runLoad}>
                Retry
              </button>
            </div>
          )}
          {incidentState.kind === "ok" &&
            (recentIncidents.length === 0 ? (
              <div className="panel empty">
                <p>No incidents so far.</p>
                <p className="muted">
                  Create one to group related alerts and write down how the problem was fixed.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="grid">
                  <thead>
                    <tr>
                      <th scope="col">Title</th>
                      <th scope="col">State</th>
                      <th scope="col">Severity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentIncidents.map((incident) => (
                      <tr key={incident.id} className={rowSpine(incident.state)}>
                        <td className="wrap">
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}
