"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import TimeChart, { type ChartPoint } from "../../../components/TimeChart";
import { useRequireAuth } from "../../../components/TopBar";
import { SkeletonChart, SkeletonDetail, SkeletonText } from "../../../components/Skeletons";
import {
  ApiError,
  ageString,
  agentServerUrl,
  api,
  parseServerTime,
  type DeviceOut,
  type EnrollmentTokenOut,
  type MetricOut,
} from "../../../lib/api";
import { copyToClipboard } from "../../../lib/clipboard";
import { STATUS_LABEL, deviceStatus } from "../../../lib/status";
import { canMutate } from "../../../lib/lifecycle";

const RANGES = [
  { key: "1h", label: "1 hour", ms: 1 * 3600_000 },
  { key: "6h", label: "6 hours", ms: 6 * 3600_000 },
  { key: "24h", label: "24 hours", ms: 24 * 3600_000 },
  { key: "7d", label: "7 days", ms: 7 * 24 * 3600_000 },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

const HISTORY_PAGE_LIMIT = 500;
const HISTORY_MAX_PAGES = 5;
const REFRESH_MS = 30_000;
// While staff wait for a new PC to connect, check more often.
const WAITING_REFRESH_MS = 5_000;

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

function downsample(points: ChartPoint[], max = 500): ChartPoint[] {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  return points.filter((_, i) => i % step === 0);
}

export default function DeviceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const auth = useRequireAuth();

  const [range, setRange] = useState<RangeKey>("24h");
  const [device, setDevice] = useState<DeviceOut | null>(null);
  const [latest, setLatest] = useState<MetricOut | null>(null);
  const [history, setHistory] = useState<MetricOut[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [volumeLabel, setVolumeLabel] = useState<string>("");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [token, setToken] = useState<EnrollmentTokenOut | null>(null);
  const [credMessage, setCredMessage] = useState("");
  const [credError, setCredError] = useState("");
  const [credBusy, setCredBusy] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState("");
  const requestId = useRef(0);
  const pollController = useRef<AbortController | null>(null);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const selected = RANGES.find((r) => r.key === range) ?? RANGES[2];
        const end = new Date(Date.now());
        const start = new Date(end.getTime() - selected.ms);
        const [found, first] = await Promise.all([
          api.device(id, signal),
          api.metrics(
            id,
            {
              start: start.toISOString(),
              end: end.toISOString(),
              limit: HISTORY_PAGE_LIMIT,
            },
            signal
          ),
        ]);
        let items = [...first.items];
        let cursor = first.next_cursor;
        let pages = 1;
        let cut = false;
        while (cursor !== null && pages < HISTORY_MAX_PAGES) {
          const next = await api.metrics(
            id,
            {
              start: start.toISOString(),
              end: end.toISOString(),
              limit: HISTORY_PAGE_LIMIT,
              cursor,
            },
            signal
          );
          items.push(...next.items);
          cursor = next.next_cursor;
          pages += 1;
        }
        if (cursor !== null) cut = true;
        if (requestId.current !== myId || signal.aborted) return;
        setDevice(found);
        setLatest(first.items[0] ?? null);
        const chronological = [...items].reverse();
        setHistory(chronological);
        setTruncated(cut);
        // Keep the selected volume if it still exists; otherwise default.
        const labels = new Set<string>();
        for (const m of chronological) for (const v of m.volumes) labels.add(v.label);
        setVolumeLabel((prev) => (prev && labels.has(prev) ? prev : Array.from(labels)[0] ?? ""));
        setNowMs(Date.now());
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
          message: err instanceof Error ? err.message : "Failed to load device.",
        });
      }
    },
    [id, range]
  );

  const waiting = token !== null;
  const runLoad = useCallback(() => {
    pollController.current?.abort();
    const controller = new AbortController();
    pollController.current = controller;
    void load(controller.signal, ++requestId.current);
  }, [load]);

  useEffect(() => {
    if (auth.state !== "ok") return;
    runLoad();
    const timer = setInterval(runLoad, waiting ? WAITING_REFRESH_MS : REFRESH_MS);
    return () => {
      requestId.current += 1;
      pollController.current?.abort();
      clearInterval(timer);
    };
  }, [auth.state, runLoad, waiting]);

  const cpuPoints = useMemo<ChartPoint[]>(
    () =>
      downsample(
        history.map((m) => ({ t: parseServerTime(m.recorded_at) ?? 0, v: m.cpu_percent }))
      ),
    [history]
  );
  const memPoints = useMemo<ChartPoint[]>(
    () =>
      downsample(
        history.map((m) => ({
          t: parseServerTime(m.recorded_at) ?? 0,
          v: m.memory_percent,
        }))
      ),
    [history]
  );
  const diskPoints = useMemo<ChartPoint[]>(
    () =>
      downsample(
        history.map((m) => ({
          t: parseServerTime(m.recorded_at) ?? 0,
          v: m.volumes.find((vol) => vol.label === volumeLabel)?.disk_percent ?? null,
        }))
      ),
    [history, volumeLabel]
  );
  const volumeLabels = useMemo(() => {
    const labels = new Set<string>();
    for (const m of history) for (const v of m.volumes) labels.add(v.label);
    return Array.from(labels).sort();
  }, [history]);

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );
  if (state.kind === "not-found")
    return (
      <div className="panel">
        <h1>Computer not found</h1>
        <p className="muted">
          It may not exist, or your account may not have access to its lab.{" "}
          <Link href="/devices">Back to computers</Link>
        </p>
      </div>
    );
  if (state.kind === "error")
    return (
      <div className="box" role="alert">
        <p>Could not load this computer.</p>
        <p className="muted">{state.message}</p>
        <button type="button" className="ghost" onClick={runLoad}>
          Retry
        </button>
      </div>
    );
  if (state.kind === "loading" || device === null) {
    return (
      <div className="fade-in">
        <p className="crumb">
          <Link href="/devices">Computers</Link>
        </p>
        <SkeletonText width="280px" height="28px" className="mb" />
        <SkeletonDetail />
        <SkeletonChart />
      </div>
    );
  }

  const status = deviceStatus(parseServerTime(device.last_seen_at), nowMs);
  // Captured so handlers (hoisted) keep the non-null narrowing.
  const currentDevice = device;

  async function issueToken() {
    setCredError("");
    setCredMessage("");
    setCredBusy(true);
    try {
      setToken(await api.issueEnrollmentToken(id));
    } catch (err) {
      setCredError(err instanceof Error ? err.message : "Could not issue a token.");
    } finally {
      setCredBusy(false);
    }
  }

  async function revokeToken() {
    if (!window.confirm("Revoke this computer's key? It stops reporting until you set it up again with a new key.")) return;
    setCredError("");
    setCredMessage("");
    setCredBusy(true);
    try {
      const result = await api.revokeAgent(id);
      setToken(null);
      setCredMessage(
        result.revoked === 0
          ? "This computer has no active key."
          : "Key revoked. This computer can no longer report."
      );
    } catch (err) {
      setCredError(err instanceof Error ? err.message : "Could not revoke credentials.");
    } finally {
      setCredBusy(false);
    }
  }

  async function toggleActive() {
    if (
      currentDevice.is_active &&
      !window.confirm("Disable this computer? LabGuard ignores its readings until you enable it again.")
    ) {
      return;
    }
    setCredError("");
    setCredMessage("");
    setCredBusy(true);
    try {
      const updated = await api.updateDevice(id, { is_active: !currentDevice.is_active });
      setDevice(updated);
      setCredMessage(updated.is_active ? "Computer enabled." : "Computer disabled.");
    } catch (err) {
      setCredError(err instanceof Error ? err.message : "Could not change the device state.");
    } finally {
      setCredBusy(false);
    }
  }

  async function saveDisplayName(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed === "" || trimmed.length > 255) {
      setNameError("Display name is required (1–255 characters).");
      return;
    }
    setNameError("");
    setNameBusy(true);
    try {
      const updated = await api.updateDevice(id, { display_name: trimmed });
      setDevice(updated);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Could not update display name.");
    } finally {
      setNameBusy(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await copyToClipboard(text);
      setCredError("");
      setCredMessage(`${label} copied.`);
    } catch {
      setCredError("This browser blocked copying. Select the text and press Ctrl+C.");
    }
  }

  const server = agentServerUrl();
  const serverIsLocal = /\/\/(localhost|127\.)/.test(server);
  const windowsCmd = token
    ? `$env:LABGUARD_API_BASE_URL='${server}'; $env:LABGUARD_AGENT_TOKEN='${token.token}'; powershell -ExecutionPolicy Bypass -File .\\connect.ps1`
    : "";
  const ubuntuCmd = token
    ? `LABGUARD_API_BASE_URL='${server}' LABGUARD_AGENT_TOKEN='${token.token}' bash ./connect.sh`
    : "";
  const connected =
    token !== null &&
    (parseServerTime(device.last_seen_at) ?? 0) > (parseServerTime(token.issued_at) ?? 0);

  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/devices">Computers</Link> / <span className="mono">{device.hostname}</span>
      </p>
      <h1>{device.display_name || device.hostname}</h1>
      <p className="page-sub">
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
      </p>

      <div className="panel">
        <dl className="kv">
          <dt>Computer name</dt>
          <dd className="mono"><strong>{device.hostname}</strong></dd>
          <dt>Label</dt>
          <dd>
            {editingName ? (
              <form className="row-actions" onSubmit={(e) => void saveDisplayName(e)}>
                <input
                  type="text"
                  aria-label="Display name"
                  maxLength={255}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                />
                <button type="submit" className="primary" disabled={nameBusy}>
                  {nameBusy ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={nameBusy}
                  onClick={() => {
                    setEditingName(false);
                    setNameError("");
                  }}
                >
                  Cancel
                </button>
                {nameError !== "" && <span role="alert" className="muted">{nameError}</span>}
              </form>
            ) : (
              <span className="row-actions mt0 mb0">
                <span>{device.display_name ?? "—"}</span>
                {auth.user !== null && canMutate(auth.user) && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setNameDraft(device.display_name ?? device.hostname);
                      setNameError("");
                      setEditingName(true);
                    }}
                  >
                    Edit name
                  </button>
                )}
              </span>
            )}
          </dd>
          <dt>Operating system</dt>
          <dd>
            {device.platform ? <span className="platform-tag">{device.platform}</span> : "—"}
          </dd>
          <dt>Agent version</dt>
          <dd className="mono">{device.agent_version ?? "—"}</dd>
          <dt>Last check-in</dt>
          <dd className="num">{ageString(parseServerTime(device.last_seen_at), nowMs)}</dd>
        </dl>
      </div>

      {auth.user !== null && canMutate(auth.user) && (
        <div className="panel">
          <h2 className="mt0">Connect this computer</h2>
          <p className="muted">
            Generate a setup key and use it on this PC. The PC then sends its CPU, memory and disk
            readings every 30 seconds.
          </p>
          {credError !== "" && (
            <div className="box" role="alert">
              <p>{credError}</p>
            </div>
          )}
          {credMessage !== "" && (
            <div className="box" role="status">
              <p>{credMessage}</p>
            </div>
          )}
          {token !== null && connected && (
            <div className="box" role="status">
              <p>
                <strong>Connected.</strong> {device.hostname} checked in with this key.
              </p>
            </div>
          )}
          {token !== null && !connected && (
            <div className="panel">
              <p className="mt0">
                <strong>Copy this key now. It is shown only once.</strong>
              </p>
              <pre className="mono pre-wrap command">{token.token}</pre>
              <button type="button" className="ghost" onClick={() => void copyText(token.token, "Setup key")}>
                Copy key
              </button>

              {serverIsLocal && (
                <p className="error-text">
                  The address below only works on this PC. To connect other PCs, close LabGuard and
                  start it with start-lan.bat.
                </p>
              )}

              <h2>On a Windows PC</h2>
              <ol className="steps">
                <li>
                  Copy the <code>LabGuard-Agent</code> folder to that PC and double-click{" "}
                  <code>connect.bat</code>.
                </li>
                <li>
                  Enter the server address <code>{server}</code>, then paste the key.
                </li>
              </ol>
              <p>Or open PowerShell inside that folder and run this one line:</p>
              <pre className="mono pre-wrap command">{windowsCmd}</pre>
              <button type="button" className="ghost" onClick={() => void copyText(windowsCmd, "Windows command")}>
                Copy Windows command
              </button>

              <h2>On an Ubuntu PC</h2>
              <p>
                Copy the project&apos;s <code>agent</code> folder to that PC, open a terminal in it
                and run:
              </p>
              <pre className="mono pre-wrap command">{ubuntuCmd}</pre>
              <button type="button" className="ghost" onClick={() => void copyText(ubuntuCmd, "Ubuntu command")}>
                Copy Ubuntu command
              </button>
              <p className="muted" role="status">
                Waiting for the first check-in from {device.hostname}…
              </p>
            </div>
          )}
          <div className="row-actions">
            <button
              type="button"
              className="primary"
              disabled={credBusy}
              onClick={() => void issueToken()}
            >
              Generate setup key
            </button>
            <button
              type="button"
              className="ghost"
              disabled={credBusy}
              onClick={() => void revokeToken()}
            >
              Revoke key
            </button>
            <button
              type="button"
              className="ghost"
              disabled={credBusy}
              onClick={() => void toggleActive()}
            >
              {device.is_active ? "Disable computer" : "Enable computer"}
            </button>
          </div>
        </div>
      )}

      <h2>Current readings</h2>
      {latest === null ? (
        <div className="panel">
          <p className="muted">
            Waiting for first check-in. Click <strong>Generate setup key</strong> above and run the command on this computer.
          </p>
        </div>
      ) : (
        <div className="panel">
          <dl className="kv">
            <dt>CPU</dt>
            <dd>
              <div className="num" style={{ fontWeight: 600 }}>{latest.cpu_percent.toFixed(1)}%</div>
              <div className="progress-track" style={{ maxWidth: "240px" }}>
                <div
                  className={`progress-fill ${latest.cpu_percent > 85 ? "bad" : latest.cpu_percent > 70 ? "warn" : "ok"}`}
                  style={{ width: `${Math.min(100, Math.max(0, latest.cpu_percent))}%` }}
                />
              </div>
            </dd>
            <dt>Memory</dt>
            <dd>
              <div className="num" style={{ fontWeight: 600 }}>{latest.memory_percent.toFixed(1)}%</div>
              <div className="progress-track" style={{ maxWidth: "240px" }}>
                <div
                  className={`progress-fill ${latest.memory_percent > 85 ? "bad" : latest.memory_percent > 70 ? "warn" : "ok"}`}
                  style={{ width: `${Math.min(100, Math.max(0, latest.memory_percent))}%` }}
                />
              </div>
            </dd>
            {latest.volumes.map((v) => (
              <Fragment key={v.label}>
                <dt>Disk {v.label}</dt>
                <dd>
                  <div className="num">
                    <strong>{v.disk_percent.toFixed(1)}%</strong> ({formatBytes(v.used_bytes)} of{" "}
                    {formatBytes(v.total_bytes)})
                  </div>
                  <div className="progress-track" style={{ maxWidth: "240px" }}>
                    <div
                      className={`progress-fill ${v.disk_percent > 90 ? "bad" : v.disk_percent > 75 ? "warn" : "ok"}`}
                      style={{ width: `${Math.min(100, Math.max(0, v.disk_percent))}%` }}
                    />
                  </div>
                </dd>
              </Fragment>
            ))}
          </dl>
        </div>
      )}

      <h2>History</h2>
      <div className="range-row" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            className="ghost"
            aria-pressed={range === r.key}
            onClick={() => setRange(r.key)}
          >
            {r.label}
          </button>
        ))}
      </div>
      {truncated && (
        <p className="muted">
          This range holds more than {HISTORY_MAX_PAGES * HISTORY_PAGE_LIMIT}{" "}
          samples; showing the {history.length} most recent.
        </p>
      )}
      {history.length === 0 ? (
        <div className="panel">
          <p>
            No samples in this range. Heartbeats arrive about every 30 seconds;
            try a wider range.
          </p>
        </div>
      ) : (
        <div className="chart-grid">
          <div className="panel">
            <TimeChart
              title="CPU usage"
              unit="%"
              points={cpuPoints}
              emptyText="No CPU samples in this range."
            />
          </div>
          <div className="panel">
            <TimeChart
              title="Memory usage"
              unit="%"
              points={memPoints}
              emptyText="No memory samples in this range."
            />
          </div>
          <div className="panel">
            {volumeLabels.length > 1 && (
              <div className="field mb">
                <span>
                  <label htmlFor="volume">Volume</label>
                </span>
                <select
                  id="volume"
                  value={volumeLabel}
                  onChange={(e) => setVolumeLabel(e.target.value)}
                >
                  {volumeLabels.map((label) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <TimeChart
              title={volumeLabel ? `Disk usage (${volumeLabel})` : "Disk usage"}
              unit="%"
              points={diskPoints}
              emptyText="No disk samples for this volume in this range."
            />
          </div>
        </div>
      )}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}
