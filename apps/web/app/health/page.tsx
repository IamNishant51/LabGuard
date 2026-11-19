"use client";

import { useEffect, useState } from "react";
import { SkeletonDetail } from "../../components/Skeletons";

type Health = { status: string; server_time: string; version: string };
type State =
  | { kind: "loading" }
  | { kind: "ok"; health: Health }
  | { kind: "error"; message: string };

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export default function HealthPage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiBase}/api/v1/health`)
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
      <h1>API Diagnostics & Gateway Health</h1>
      <p className="page-sub">
        Direct diagnostic ping to the campus LabGuard API backend.
      </p>
      {state.kind === "loading" && <SkeletonDetail />}
      {state.kind === "ok" && (
        <div className="panel">
          <p>
            <span className="badge badge-online">
              <span className="pulse-dot" /> Reachable
            </span>
          </p>
          <dl className="kv">
            <dt>Backend Status</dt>
            <dd><strong>{state.health.status}</strong></dd>
            <dt>Server Clock (UTC)</dt>
            <dd className="mono">{state.health.server_time}</dd>
            <dt>API Version</dt>
            <dd className="mono">{state.health.version}</dd>
          </dl>
        </div>
      )}
      {state.kind === "error" && (
        <div className="box" role="alert">
          <p>API is not reachable.</p>
          <p className="muted">
            Expected when the backend is stopped. Start it with
            `uvicorn labguard_api.main:app` in `services/api`, then retry. (
            {state.message})
          </p>
          <button type="button" className="ghost" onClick={() => window.location.reload()}>
            Retry Diagnostics
          </button>
        </div>
      )}
    </div>
  );
}
