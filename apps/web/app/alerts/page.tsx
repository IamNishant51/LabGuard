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
  type AlertOut,
  type DeviceOut,
  type LabOut,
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

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;
const REFRESH_MS = 30_000;

function formatTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

export default function AlertsPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [ruleNames, setRuleNames] = useState<Map<string, string>>(new Map());
  const [labId, setLabId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [ruleId, setRuleId] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AlertOut[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepStatus, setSweepStatus] = useState("");
  const [sweepError, setSweepError] = useState("");
  const requestId = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [labId, deviceId, ruleId, stateFilter, severityFilter]);

  const scope = useMemo(
    () => ({
      lab_id: labId || undefined,
      device_id: deviceId || undefined,
      rule_id: ruleId || undefined,
      severity: severityFilter || undefined,
    }),
    [labId, deviceId, ruleId, severityFilter]
  );

  // Name maps refresh only when the lab scope changes (not on every poll).
  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const wanted = labId || undefined;
    Promise.all([
      api.labs(100, controller.signal),
      api.devices({ lab_id: wanted, page: 1, page_size: NAME_PAGE_SIZE }, controller.signal),
      api.alertRules(
        { lab_id: wanted, page: 1, page_size: NAME_PAGE_SIZE },
        controller.signal
      ),
    ])
      .then(([labsPage, devicesPage, rulesPage]) => {
        if (controller.signal.aborted) return;
        setLabs(labsPage.items);
        setDevices(devicesPage.items);
        setRuleNames(new Map(rulesPage.items.map((r) => [r.id, r.name])));
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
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
          api.alerts({ ...scope, state: stateFilter || undefined, page, page_size: TABLE_PAGE_SIZE }, signal),
          ...ALERT_STATES.map((s) =>
            api.alerts({ ...scope, state: s, page: 1, page_size: 1 }, signal)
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
        setMessage(err instanceof Error ? err.message : "Failed to load alerts.");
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

  const deviceName = useMemo(() => {
    const map = new Map(devices.map((d) => [d.id, d.hostname]));
    return (id: string) => map.get(id) ?? shortId(id);
  }, [devices]);

  const labName = useMemo(() => {
    const map = new Map(labs.map((l) => [l.id, l.name]));
    return (id: string) => map.get(id) ?? shortId(id);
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
  const filtered = labId !== "" || deviceId !== "" || ruleId !== "" || stateFilter !== "" || severityFilter !== "";
  const canSweep = canMutate(auth.user) && (labId !== "" || auth.user?.role === "admin");

  async function runSweep() {
    setSweepBusy(true);
    setSweepStatus("");
    setSweepError("");
    try {
      const res = await api.presenceSweep(labId || undefined);
      setSweepStatus(
        `Offline check finished: ${res.evaluated_devices} PCs checked, ${res.opened} new alerts, ${res.resolved} cleared.`
      );
      const ctrl = new AbortController();
      void load(ctrl.signal, ++requestId.current);
    } catch (err) {
      setSweepError(err instanceof Error ? err.message : "Could not run presence sweep.");
    } finally {
      setSweepBusy(false);
    }
  }

  return (
    <div className="fade-in">
      <div className="page-head">
        <div>
          <h1>Alerts</h1>
          <p className="page-sub">
            Automatic warnings when a computer crosses a CPU, memory, disk, or offline limit.
          </p>
        </div>
        {canMutate(auth.user) && (
          <div className="row-actions">
            <button
              type="button"
              className="ghost"
              disabled={sweepBusy || !canSweep}
              title={canSweep ? "Check if any computer stopped checking in" : "Choose a lab below first to check its computers."}
              onClick={() => void runSweep()}
            >
              {sweepBusy ? "Checking…" : "Check for Offline PCs Now"}
            </button>
          </div>
        )}
      </div>
      {sweepError !== "" && (
        <div className="box" role="alert">
          <p>{sweepError}</p>
        </div>
      )}
      {sweepStatus !== "" && (
        <div className="box" role="status">
          <p>{sweepStatus}</p>
        </div>
      )}

      {state === "loading" && (
        <div className="fade-in">
          <SkeletonCards count={3} />
          <SkeletonTable columns={6} rows={8} />
        </div>
      )}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load alerts.</p>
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
          <div className="summary-row" aria-label="Alert state summary">
            {ALERT_STATES.map((s) => (
              <div className="summary-cell" key={s}>
                <div className="count num">{counts[s] ?? 0}</div>
                <div className="label">{STATE_LABEL[s]}</div>
              </div>
            ))}
          </div>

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
                  setRuleId("");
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
                <label htmlFor="rule">Rule</label>
              </span>
              <select id="rule" value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
                <option value="">All rules</option>
                {Array.from(ruleNames.entries()).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="alert-state">State</label>
              </span>
              <select
                id="alert-state"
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
              <p>{filtered ? "No alerts match these filters." : "No alerts exist."}</p>
              {filtered && (
                <p className="muted">Clear a filter to see more alerts.</p>
              )}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">State</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Rule</th>
                    <th scope="col">Device</th>
                    <th scope="col">Triggered</th>
                    <th scope="col">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((alert) => (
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
                      <td>{ruleNames.get(alert.rule_id) ?? shortId(alert.rule_id)}</td>
                      <td>
                        <Link href={`/devices/${alert.device_id}`}>
                          {deviceName(alert.device_id)}
                        </Link>
                      </td>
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
              Page {page} of {totalPages} · {total} alert{total === 1 ? "" : "s"}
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
