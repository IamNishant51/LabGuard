"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopyIcon, PencilIcon } from "lucide-react";
import {
  AuthPending,
  Choice,
  ConfirmButton,
  Empty,
  Field,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  RowsSkeleton,
} from "../../../components/Kit";
import TimeChart, { type ChartPoint } from "../../../components/TimeChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { useRequireAuth } from "../../../lib/auth";
import { copyToClipboard } from "../../../lib/clipboard";
import { deviceStatus } from "../../../lib/status";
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

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const back = (
    <Link href="/devices" className="link">
      Computers
    </Link>
  );

  if (state.kind === "not-found")
    return (
      <Empty title="Computer not found">
        It may not exist, or your account may not have access to its lab. Go back to {back}.
      </Empty>
    );
  if (state.kind === "error")
    return <LoadError what="this computer" message={state.message} onRetry={runLoad} />;
  if (state.kind === "loading" || device === null) return <RowsSkeleton />;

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

  const mayEdit = canMutate(auth.user);

  const setup = mayEdit && (
    <section aria-labelledby="setup-heading" className="mb-12">
      <h2 id="setup-heading">Setup key</h2>
      <p className="mt-1 mb-5 max-w-[90ch] text-muted-foreground">
        Use a key on this PC once, and it sends its CPU, memory and disk readings every 30 seconds.
      </p>
      {credError !== "" && <Notice tone="bad">{credError}</Notice>}
      {credMessage !== "" && <Notice>{credMessage}</Notice>}
      {token !== null && connected && (
        <Notice title="Connected.">{device.hostname} checked in with this key.</Notice>
      )}
      {token !== null && !connected && (
        <div className="mb-6 grid max-w-3xl gap-6">
          <div>
            <p className="mb-2 font-medium">Copy this key now. It is shown only once.</p>
            <Command text={token.token} label="Copy key" onCopy={() => void copyText(token.token, "Setup key")} />
          </div>

          {serverIsLocal && (
            <Notice tone="bad" title="This address only works on this PC.">
              To connect other PCs, close LabGuard and start it with start-lan.bat.
            </Notice>
          )}

          <Tabs defaultValue="windows" className="gap-4">
            <TabsList>
              <TabsTrigger value="windows">Windows</TabsTrigger>
              <TabsTrigger value="ubuntu">Ubuntu</TabsTrigger>
            </TabsList>
            <TabsContent value="windows">
              <ol className="mb-5 grid list-decimal gap-1.5 pl-5">
                <li>
                  Copy the <code>LabGuard-Agent</code> folder to that PC and double-click{" "}
                  <code>connect.bat</code>.
                </li>
                <li>
                  Enter the server address <code>{server}</code>, then paste the key.
                </li>
              </ol>
              <p className="mb-2">Or open PowerShell inside that folder and run this one line:</p>
              <Command
                text={windowsCmd}
                label="Copy Windows command"
                onCopy={() => void copyText(windowsCmd, "Windows command")}
              />
            </TabsContent>
            <TabsContent value="ubuntu">
              <p className="mb-2">
                Copy the project&apos;s <code>agent</code> folder to that PC, open a terminal in it and
                run:
              </p>
              <Command
                text={ubuntuCmd}
                label="Copy Ubuntu command"
                onCopy={() => void copyText(ubuntuCmd, "Ubuntu command")}
              />
            </TabsContent>
          </Tabs>
          <p className="text-muted-foreground" role="status">
            Waiting for the first check-in from {device.hostname}…
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={latest === null && token === null ? "default" : "secondary"}
          disabled={credBusy}
          onClick={() => void issueToken()}
        >
          Generate setup key
        </Button>
        <ConfirmButton
          title="Revoke this computer's key?"
          description="It stops reporting until you set it up again with a new key."
          confirm="Revoke key"
          destructive
          disabled={credBusy}
          onConfirm={() => void revokeToken()}
        >
          Revoke key
        </ConfirmButton>
        {device.is_active ? (
          <ConfirmButton
            title="Disable this computer?"
            description="LabGuard ignores its readings until you enable it again."
            confirm="Disable"
            disabled={credBusy}
            onConfirm={() => void toggleActive()}
          >
            Disable computer
          </ConfirmButton>
        ) : (
          <Button type="button" variant="secondary" size="sm" disabled={credBusy} onClick={() => void toggleActive()}>
            Enable computer
          </Button>
        )}
      </div>
    </section>
  );

  return (
    <>
      <PageHeader
        back={back}
        title={device.display_name || device.hostname}
        sub={
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <Mark kind={status} className="text-foreground" />
            {!device.is_active && <Mark kind="disabled" className="text-foreground" />}
            {device.last_seen_at !== null && (
              <span>Checked in {ageString(parseServerTime(device.last_seen_at), nowMs)}</span>
            )}
            {device.display_name && <span>{device.hostname}</span>}
            {device.platform && <span>{device.platform}</span>}
            {device.agent_version && <span>Agent {device.agent_version}</span>}
          </span>
        }
      >
        {mayEdit && !editingName && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setNameDraft(device.display_name ?? device.hostname);
              setNameError("");
              setEditingName(true);
            }}
          >
            <PencilIcon aria-hidden="true" />
            Edit label
          </Button>
        )}
      </PageHeader>

      {editingName && (
        <form className="mb-10 grid max-w-md gap-3" onSubmit={(e) => void saveDisplayName(e)}>
          {nameError !== "" && <Notice tone="bad">{nameError}</Notice>}
          <Field id="display-name" label="Label">
            <Input
              id="display-name"
              maxLength={255}
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={nameBusy}>
              {nameBusy ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={nameBusy} onClick={() => setEditingName(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* A PC that never reported needs its key first; otherwise readings come first. */}
      {device.last_seen_at === null && setup}

      {latest !== null && (
        <section aria-label="Current readings" className="mb-12 grid gap-x-10 gap-y-8 rounded-2xl bg-secondary px-6 py-7 sm:grid-cols-2 sm:px-8 lg:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
          <Reading label="CPU" percent={latest.cpu_percent} warn={70} bad={85} />
          <Reading label="Memory" percent={latest.memory_percent} warn={70} bad={85} />
          {latest.volumes.map((v) => (
            <Reading
              key={v.label}
              label={`Disk ${v.label}`}
              percent={v.disk_percent}
              warn={75}
              bad={90}
              note={`${formatBytes(v.used_bytes)} of ${formatBytes(v.total_bytes)}`}
            />
          ))}
        </section>
      )}

      {device.last_seen_at !== null && (
        <section aria-labelledby="history-heading" className="mb-14">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 id="history-heading">History</h2>
            <div className="flex flex-wrap items-center gap-2">
              {volumeLabels.length > 1 && (
                <Choice
                  id="volume"
                  label="Disk volume"
                  filter
                  value={volumeLabel}
                  onChange={setVolumeLabel}
                  options={volumeLabels.map((label) => [label, `Disk ${label}`])}
                  className="bg-secondary! text-foreground! [&_svg]:text-muted-foreground!"
                />
              )}
              <div role="group" aria-label="Time range" className="flex rounded-full bg-secondary p-1">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    aria-pressed={range === r.key}
                    onClick={() => setRange(r.key)}
                    className="h-10 rounded-full px-3.5 text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-raised aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-[0_1px_2px_rgb(0_0_0/0.1)] lg:h-7"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {truncated && (
            <p className="mb-4 text-muted-foreground">
              This range holds more than {HISTORY_MAX_PAGES * HISTORY_PAGE_LIMIT} samples; showing the{" "}
              {history.length} most recent.
            </p>
          )}
          {history.length === 0 ? (
            <Empty title="No readings in this range">Try a wider range.</Empty>
          ) : (
            <div className="grid gap-x-12 gap-y-10 xl:grid-cols-3">
              <TimeChart title="CPU" unit="%" points={cpuPoints} emptyText="No CPU samples in this range." />
              <TimeChart title="Memory" unit="%" points={memPoints} emptyText="No memory samples in this range." />
              <TimeChart
                title={volumeLabel ? `Disk ${volumeLabel}` : "Disk"}
                unit="%"
                points={diskPoints}
                emptyText="No disk samples for this volume in this range."
              />
            </div>
          )}
        </section>
      )}

      {device.last_seen_at !== null && setup}
    </>
  );
}

function Command({ text, label, onCopy }: { text: string; label: string; onCopy: () => void }) {
  return (
    <>
      <pre className="command">{text}</pre>
      <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={onCopy}>
        <CopyIcon aria-hidden="true" />
        {label}
      </Button>
    </>
  );
}

function Reading({
  label,
  percent,
  warn,
  bad,
  note,
}: {
  label: string;
  percent: number;
  warn: number;
  bad: number;
  note?: string;
}) {
  const tone = percent > bad ? "var(--bad)" : percent > warn ? "var(--warn)" : "var(--ink)";
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-[34px] leading-none font-semibold tracking-[-0.035em] tabular-nums">
          {percent.toFixed(1)}%
        </span>
        {percent > warn && (
          <span style={{ color: percent > bad ? "var(--bad-fg)" : "var(--warn-fg)" }}>
            {percent > bad ? "Very high" : "High"}
          </span>
        )}
      </p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-foreground/15" aria-hidden="true">
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%`, background: tone }}
        />
      </div>
      {note && <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">{note}</p>}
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
