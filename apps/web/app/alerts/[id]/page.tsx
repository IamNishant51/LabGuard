"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequireAuth } from "../../../components/TopBar";
import { SkeletonDetail, SkeletonText } from "../../../components/Skeletons";
import { ApiError, api, type AlertOut, type AlertRuleOut } from "../../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  conflictMessage,
  severityBadge,
  shortId,
  stateBadge,
} from "../../../lib/lifecycle";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

function formatTime(value: string | null): string {
  if (value === null) return "—";
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

export default function AlertDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const auth = useRequireAuth();

  const [alert, setAlert] = useState<AlertOut | null>(null);
  const [rule, setRule] = useState<AlertRuleOut | null>(null);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [actionMessage, setActionMessage] = useState("");
  const [acting, setActing] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const found = await api.alert(id, signal);
        let ruleOut: AlertRuleOut | null = null;
        try {
          ruleOut = await api.alertRule(found.rule_id, signal);
        } catch (err) {
          // Rule context is a nicety; a missing rule must not hide the alert.
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (err instanceof ApiError && err.unauthenticated) return;
        }
        if (requestId.current !== myId || signal.aborted) return;
        setAlert(found);
        setRule(ruleOut);
        setState({ kind: "ok" });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // gate redirects
        if (err instanceof ApiError && err.status === 404) {
          setState({ kind: "not-found" });
          return;
        }
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Failed to load alert.",
        });
      }
    },
    [id]
  );

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const myId = ++requestId.current;
    void load(controller.signal, myId);
    return () => {
      requestId.current += 1;
      controller.abort();
    };
  }, [auth.state, load]);

  const refresh = useCallback(() => {
    const controller = new AbortController();
    void load(controller.signal, ++requestId.current);
  }, [load]);

  async function mutate(kind: "acknowledge" | "resolve") {
    if (acting) return;
    if (kind === "resolve" && !window.confirm("Resolve this alert? This is terminal.")) return;
    setActing(true);
    setActionMessage("");
    try {
      const updated =
        kind === "acknowledge" ? await api.acknowledgeAlert(id) : await api.resolveAlert(id);
      setAlert(updated);
      setActionMessage(kind === "acknowledge" ? "Alert acknowledged." : "Alert resolved.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "INVALID_STATE_TRANSITION") {
        setActionMessage(conflictMessage(err.message));
        refresh();
      } else if (err instanceof Error) {
        setActionMessage(err.message);
      } else {
        setActionMessage("Action failed.");
      }
    } finally {
      setActing(false);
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

  if (state.kind === "loading" || alert === null) {
    return (
      <div className="fade-in">
        <p className="crumb">
          <Link href="/alerts">Alerts</Link> / <SkeletonText width="100px" />
        </p>
        <SkeletonText width="220px" height="28px" className="mb" />
        <SkeletonDetail />
      </div>
    );
  }
  if (state.kind === "not-found")
    return (
      <div className="panel">
        <p>Alert not found.</p>
        <p className="muted">
          It may not exist, or your account may not see its lab.{" "}
          <Link href="/alerts">Back to alerts</Link>
        </p>
      </div>
    );
  if (state.kind === "error")
    return (
      <div className="box" role="alert">
        <p>Could not load alert.</p>
        <p className="muted">{state.message}</p>
        <button type="button" className="ghost" onClick={refresh}>
          Retry
        </button>
      </div>
    );

  const mayMutate = canMutate(auth.user);
  const canAck = alert.state === "open";
  const canResolve = alert.state === "open" || alert.state === "acknowledged";

  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/alerts">Alerts</Link> / {shortId(alert.id)}
      </p>
      <h1>
        <span className={stateBadge(alert.state)}>{STATE_LABEL[alert.state] ?? alert.state}</span>{" "}
        <span className={severityBadge(alert.severity)}>
          {SEVERITY_LABEL[alert.severity] ?? alert.severity}
        </span>
      </h1>
      <p className="page-sub">
        {rule ? `Rule “${rule.name}”` : `Rule ${shortId(alert.rule_id)}`} · threshold{" "}
        {alert.threshold}
        {alert.triggered_value !== null && ` · triggered at ${alert.triggered_value}`}
      </p>

      {actionMessage !== "" && (
        <div className="box" role="status">
          <p>{actionMessage}</p>
        </div>
      )}

      {mayMutate && (canAck || canResolve) && (
        <div className="row-actions">
          {canAck && (
            <button type="button" className="primary" disabled={acting} onClick={() => void mutate("acknowledge")}>
              {acting ? "Saving…" : "Mark as Seen (Acknowledge)"}
            </button>
          )}
          {canResolve && (
            <button type="button" className="ghost" disabled={acting} onClick={() => void mutate("resolve")}>
              {acting ? "Saving…" : "Mark as Fixed (Resolve)"}
            </button>
          )}
        </div>
      )}

      <dl className="detail-list">
        <dt>State</dt>
        <dd>{STATE_LABEL[alert.state] ?? alert.state}</dd>
        <dt>Severity</dt>
        <dd>{SEVERITY_LABEL[alert.severity] ?? alert.severity}</dd>
        <dt>Rule</dt>
        <dd>
          {rule
            ? `${rule.name} (${rule.metric} > ${rule.threshold}, ${rule.consecutive_samples} sample${rule.consecutive_samples === 1 ? "" : "s"})`
            : shortId(alert.rule_id)}
        </dd>
        <dt>Computer</dt>
        <dd>
          <Link href={`/devices/${alert.device_id}`}>Open computer details →</Link>
        </dd>
        <dt>Triggered value</dt>
        <dd className="num">{alert.triggered_value === null ? "—" : alert.triggered_value}</dd>
        <dt>Opened</dt>
        <dd>{formatTime(alert.opened_at)}</dd>
        <dt>Acknowledged</dt>
        <dd>
          {alert.acknowledged_at === null
            ? "—"
            : `${formatTime(alert.acknowledged_at)} by ${shortId(alert.acknowledged_by)}`}
        </dd>
        <dt>Resolved</dt>
        <dd>
          {alert.resolved_at === null
            ? "—"
            : `${formatTime(alert.resolved_at)}${alert.resolved_by === null ? " (automatic recovery)" : ` by ${shortId(alert.resolved_by)}`}`}
        </dd>
      </dl>
    </div>
  );
}
