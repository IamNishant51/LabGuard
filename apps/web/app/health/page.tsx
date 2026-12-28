"use client";

import { useEffect, useState } from "react";
import { Facts, Notice, PageHeader, RowsSkeleton } from "../../components/Kit";
import { Button } from "@/components/ui/button";
import { API_BASE, formatTime } from "../../lib/api";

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

  const title = {
    loading: "Checking the server…",
    ok: "The server is working",
    error: "Cannot reach the server",
  }[state.kind];

  return (
    <>
      <PageHeader title={title} sub="Whether this page can reach the LabGuard server." />
      {state.kind === "loading" && <RowsSkeleton rows={3} />}
      {state.kind === "ok" && (
        <Facts
          items={[
            ["Status", state.health.status],
            ["Server time", formatTime(state.health.server_time)],
            ["Version", state.health.version],
          ]}
        />
      )}
      {state.kind === "error" && (
        <Notice
          tone="bad"
          title="Start LabGuard again on the server PC."
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => window.location.reload()}>
              Check again
            </Button>
          }
        >
          Use <code>start-lan.bat</code>, <code>start.bat</code> or <code>./start.sh</code>. (
          {state.message})
        </Notice>
      )}
    </>
  );
}
