"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlusIcon, RefreshCwIcon } from "lucide-react";
import {
  AuthPending,
  Choice,
  Empty,
  LoadError,
  Mark,
  PageHeader,
  RowsSkeleton,
  Screen,
  byName,
} from "../../components/Kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiError,
  ageString,
  api,
  parseServerTime,
  type AlertOut,
  type AlertRuleOut,
  type DeviceOut,
  type IncidentOut,
  type LabOut,
  type StateCounts,
  type SummaryOut,
  formatTime,
} from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { STATUS_LABEL, deviceStatus, type DeviceStatus } from "../../lib/status";
import { canMutate, formatReading, shortId } from "../../lib/lifecycle";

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
  const [nowMs, setNowMs] = useState(() => Date.now());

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
            setNowMs(Date.now());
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

  const rooms = useMemo(
    () =>
      labs
        .map((lab) => ({
          lab,
          pcs: devices
            .filter((d) => d.lab_id === lab.id)
            .sort((a, b) => a.hostname.localeCompare(b.hostname, undefined, { numeric: true })),
        }))
        .filter(({ pcs }) => pcs.length > 0),
    [labs, devices]
  );

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const total = presence?.total ?? 0;
  const hostById = new Map(devices.map((d) => [d.id, d.hostname]));
  const ruleById = new Map(rules.map((r) => [r.id, r]));

  return (
    <>
      <PageHeader
        title={
          presence === null
            ? "Checking computers…"
            : total === 0
              ? "No computers yet"
              : `${presence.online} of ${total} computers online`
        }
        sub="Updates every 30 seconds."
      >
        <Choice
          id="lab"
          label="Show lab"
          filter
          value={labId}
          onChange={setLabId}
          options={[["", "All labs"], ...byName(labs)]}
        />
        <Button type="button" variant="secondary" size="sm" onClick={runLoad} disabled={refreshing}>
          <RefreshCwIcon className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          Refresh
        </Button>
      </PageHeader>

      {presence === null && alertState.kind === "loading" && <Skeleton className="h-60 rounded-2xl" />}

      {presence !== null && total === 0 && (
        <Empty title="Add your first lab PC">
          <p>Add the PC, then run its setup command on it. It shows up here within 30 seconds.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href="/devices">Go to Computers</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/guide">Read the help guide</Link>
            </Button>
          </div>
        </Empty>
      )}

      {presence !== null && total > 0 && (
        <section aria-label="Computers by lab" className="rounded-2xl bg-secondary px-4 pt-4 pb-6 sm:px-8 sm:pt-6 sm:pb-8">
          <ul className="flex flex-wrap gap-x-7 gap-y-1">
            {(Object.keys(STATUS_LABEL) as DeviceStatus[]).map((status) => (
              <li key={status}>
                <Link
                  href={`/devices?status=${status}${labId ? `&lab=${labId}` : ""}`}
                  className="status-link flex h-11 items-center gap-2 underline-offset-4 hover:underline lg:h-9"
                >
                  <Mark kind={status} />
                  <span className="font-semibold tabular-nums">{presence[status]}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-6 grid gap-x-12 gap-y-10 xl:grid-cols-2">
            {rooms.map(({ lab, pcs }) => (
              <Room key={lab.id} lab={lab} pcs={pcs} nowMs={nowMs} />
            ))}
          </div>
          {total > devices.length && (
            <p className="mt-6 text-muted-foreground">
              Showing the first {devices.length} of {total}.{" "}
              <Link href="/devices" className="link">
                See all computers
              </Link>
            </p>
          )}
        </section>
      )}

      <div className="mt-12 grid gap-x-16 gap-y-12 xl:grid-cols-2">
        <section aria-labelledby="alerts-heading" className="min-w-0">
          <SectionHead id="alerts-heading" title="Recent alerts" open={alertCounts.open} href="/alerts" all="All alerts" />
          {alertState.kind === "loading" && <RowsSkeleton rows={4} />}
          {alertState.kind === "error" && (
            <LoadError what="alerts" message={alertState.message} onRetry={runLoad} />
          )}
          {alertState.kind === "ok" &&
            (recentAlerts.length === 0 ? (
              <Empty title="No alerts so far">
                One appears when a computer crosses a limit in{" "}
                <Link href="/alert-rules" className="link">
                  Alert rules
                </Link>
                .
              </Empty>
            ) : (
              <ul className="-mx-3">
                {recentAlerts.map((alert) => {
                  const rule = ruleById.get(alert.rule_id);
                  return (
                    <ListRow
                      key={alert.id}
                      href={`/alerts/${alert.id}`}
                      title={rule?.name ?? `Alert ${shortId(alert.id)}`}
                      sub={`${hostById.get(alert.device_id) ?? shortId(alert.device_id)}, read ${formatReading(alert.triggered_value, rule?.metric)}`}
                      state={alert.state}
                      when={formatTime(alert.opened_at)}
                    />
                  );
                })}
              </ul>
            ))}
        </section>

        <section aria-labelledby="incidents-heading" className="min-w-0">
          <SectionHead id="incidents-heading" title="Recent incidents" open={incidentCounts.open} href="/incidents" all="All incidents">
            {canMutate(auth.user) && (
              <Button asChild variant="ghost" size="sm">
                <Link href="/incidents/new">
                  <PlusIcon aria-hidden="true" />
                  New incident
                </Link>
              </Button>
            )}
          </SectionHead>
          {incidentState.kind === "loading" && <RowsSkeleton rows={4} />}
          {incidentState.kind === "error" && (
            <LoadError what="incidents" message={incidentState.message} onRetry={runLoad} />
          )}
          {incidentState.kind === "ok" &&
            (recentIncidents.length === 0 ? (
              <Empty title="No incidents so far">
                Create one to group related alerts and write down the fix.
              </Empty>
            ) : (
              <ul className="-mx-3">
                {recentIncidents.map((incident) => (
                  <ListRow
                    key={incident.id}
                    href={`/incidents/${incident.id}`}
                    title={incident.title}
                    sub={`${incident.alert_count} alert${incident.alert_count === 1 ? "" : "s"} attached`}
                    state={incident.state}
                    when={formatTime(incident.created_at)}
                  />
                ))}
              </ul>
            ))}
        </section>
      </div>
    </>
  );
}

/** One lab drawn as its room: each PC is a screen on a shared desk. */
function Room({ lab, pcs, nowMs }: { lab: LabOut; pcs: DeviceOut[]; nowMs: number }) {
  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-baseline gap-x-3">
        <h2>{lab.name}</h2>
        {lab.location && <p className="text-muted-foreground">{lab.location}</p>}
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-y-5">
        {pcs.map((pc) => {
          const seen = parseServerTime(pc.last_seen_at);
          const status = deviceStatus(seen, nowMs);
          return (
            <li key={pc.id} className="flex flex-col">
              <Link
                href={`/devices/${pc.id}`}
                title={pc.display_name ?? undefined}
                aria-label={`${pc.hostname}, ${STATUS_LABEL[status]}`}
                className="group flex flex-1 flex-col rounded-md"
              >
                <span className="mx-auto mt-auto block w-[76px] transition-transform duration-200 ease-out group-hover:-translate-y-1">
                  <Screen status={status} />
                  <span className="stand block" />
                </span>
                <span className="desk block truncate px-2 py-0.5 text-center text-[13px] font-medium">
                  {pc.hostname}
                </span>
                <span className="mt-1.5 text-center text-[13px] text-muted-foreground">
                  {status === "online" ? "Online" : status === "never_seen" ? "Not connected" : `Seen ${ageString(seen, nowMs)}`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SectionHead({
  id,
  title,
  open,
  href,
  all,
  children,
}: {
  id: string;
  title: string;
  open: number;
  href: string;
  all: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-4">
      <h2 id={id}>
        {title} <span className="font-normal text-muted-foreground">{open} open</span>
      </h2>
      <span className="flex items-center">
        {children}
        <Button asChild variant="ghost" size="sm">
          <Link href={href}>{all}</Link>
        </Button>
      </span>
    </div>
  );
}

function ListRow({
  href,
  title,
  sub,
  state,
  when,
}: {
  href: string;
  title: string;
  sub: string;
  state: string;
  when: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center justify-between gap-6 rounded-xl px-3 py-3 transition-colors hover:bg-secondary"
      >
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium">{title}</span>
          <span className="block truncate text-muted-foreground">{sub}</span>
        </span>
        <span className="shrink-0 text-right">
          <Mark kind={state} />
          <span className="block text-[13px] text-muted-foreground">{when}</span>
        </span>
      </Link>
    </li>
  );
}
