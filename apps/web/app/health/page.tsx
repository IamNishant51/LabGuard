"use client";

import { useEffect, useState } from "react";
import { SkeletonDetail } from "../../components/Skeletons";
import { API_BASE } from "../../lib/api";

type Health = { status: string; server_time: string; version: string };
type State =
  | { kind: "loading" }
  | { kind: "ok"; health: Health }
  | { kind: "error"; message: string };

export default function HealthPage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/v1/health`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<Health>;
      })
      .then((health) => {
        if (!cancelled) setState({ kind: "ok", health });
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({
            kind: "error",
            message: err instanceof Error ? err.message : "Unknown error",
          });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="fade-in">
      <h1>System check</h1>
      <p className="page-sub">
        Shows whether this page can reach the LabGuard server.
      </p>
      {state.kind === "loading" && <SkeletonDetail />}
      {state.kind === "ok" && (
        <div className="panel">
          <p>
            <span className="badge badge-online">
              <span className="pulse-dot" /> Server Connected
            </span>
          </p>
          <dl className="kv">
            <dt>Server Status</dt>
            <dd><strong>{state.health.status}</strong></dd>
            <dt>Server Time (UTC)</dt>
            <dd className="mono">{state.health.server_time}</dd>
            <dt>Version</dt>
            <dd className="mono">{state.health.version}</dd>
          </dl>
        </div>
      )}
      {state.kind === "error" && (
        <div className="box" role="alert">
          <p>Cannot reach the LabGuard server.</p>
          <p className="muted">
            On the server PC, start LabGuard again with <code>start-lan.bat</code>,{" "}
            <code>start.bat</code> or <code>./start.sh</code>. ({state.message})
          </p>
          <button type="button" className="ghost" onClick={() => window.location.reload()}>
            Check Again
          </button>
        </div>
      )}
    </div>
  );
}
