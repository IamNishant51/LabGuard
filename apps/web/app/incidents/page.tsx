"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import {
  AuthPending,
  Choice,
  CountTabs,
  Empty,
  LoadError,
  Mark,
  PageHeader,
  Pager,
  RowsSkeleton,
  byHost,
  byLabel,
  byName,
} from "../../components/Kit";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ALERT_STATES,
  ApiError,
  api,
  type DeviceOut,
  type IncidentOut,
  type LabOut,
  formatTime,
} from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { SEVERITY_LABEL, canMutate } from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;
const REFRESH_MS = 30_000;

export default function IncidentsPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [labId, setLabId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<IncidentOut[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);
  const pollController = useRef<AbortController | null>(null);

  useEffect(() => {
    setPage(1);
  }, [labId, deviceId, stateFilter, severityFilter]);

  const scope = useMemo(
    () => ({
      lab_id: labId || undefined,
      device_id: deviceId || undefined,
      severity: severityFilter || undefined,
    }),
    [labId, deviceId, severityFilter]
  );

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const wanted = labId || undefined;
    Promise.all([
      api.labs(100, controller.signal),
      api.devices({ lab_id: wanted, page: 1, page_size: NAME_PAGE_SIZE }, controller.signal),
    ])
      .then(([labsPage, devicesPage]) => {
        if (controller.signal.aborted) return;
        setLabs(labsPage.items);
        setDevices(devicesPage.items);
      })
      .catch(() => {
        // Name maps are a nicety; the table load below reports real errors.
      });
    return () => controller.abort();
  }, [auth.state, labId]);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const [table, summary] = await Promise.all([
          api.incidents(
            { ...scope, state: stateFilter || undefined, page, page_size: TABLE_PAGE_SIZE },
            signal
          ),
          api.summary(labId || undefined, signal),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setRows(table.items);
        setTotal(table.total);
        setCounts({ ...summary.incidents });
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load incidents.");
        setState("error");
      }
    },
    [scope, stateFilter, page, labId]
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

  const labName = useMemo(() => {
    const map = new Map(labs.map((l) => [l.id, l.name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [labs]);

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const filtered = labId !== "" || deviceId !== "" || stateFilter !== "" || severityFilter !== "";

  return (
    <>
      <PageHeader title="Incidents" sub="Group related alerts, then record how the problem was fixed.">
        {canMutate(auth.user) && (
          <Button asChild size="sm">
            <Link href="/incidents/new">
              <PlusIcon aria-hidden="true" />
              New incident
            </Link>
          </Button>
        )}
      </PageHeader>

      {state === "loading" && <RowsSkeleton rows={8} />}
      {state === "error" && <LoadError what="incidents" message={message} onRetry={runLoad} />}
      {state === "ok" && (
        <>
          <CountTabs
            label="Filter incidents by state"
            items={ALERT_STATES.map((kind) => ({ kind, count: counts[kind] ?? 0 }))}
            value={stateFilter}
            onPick={setStateFilter}
          />

          <div className="mb-5 flex flex-wrap gap-2">
            <Choice
              id="lab"
              label="Lab"
              filter
              value={labId}
              onChange={(value) => {
                setLabId(value);
                setDeviceId("");
              }}
              options={[["", "All labs"], ...byName(labs)]}
            />
            <Choice
              id="device"
              label="Computer"
              filter
              value={deviceId}
              onChange={setDeviceId}
              options={[["", "All computers"], ...byHost(devices)]}
            />
            <Choice
              id="severity"
              label="Severity"
              filter
              value={severityFilter}
              onChange={setSeverityFilter}
              options={[["", "All severities"], ...byLabel(SEVERITY_LABEL)]}
            />
          </div>

          {rows.length === 0 ? (
            <Empty title={filtered ? "No incidents match" : "No incidents so far"}>
              {filtered
                ? "Clear a filter to see more incidents."
                : "Create one when several alerts point to the same problem."}
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Incident</TableHead>
                  <TableHead scope="col">State</TableHead>
                  <TableHead scope="col">Severity</TableHead>
                  <TableHead scope="col">Lab</TableHead>
                  <TableHead scope="col">Alerts</TableHead>
                  <TableHead scope="col">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((incident) => (
                  <TableRow key={incident.id}>
                    <TableCell className="min-w-56 whitespace-normal">
                      <Link href={`/incidents/${incident.id}`} className="row-link">
                        {incident.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Mark kind={incident.state} />
                    </TableCell>
                    <TableCell>
                      <Mark kind={incident.severity} />
                    </TableCell>
                    <TableCell>{labName(incident.lab_id)}</TableCell>
                    <TableCell>{incident.alert_count}</TableCell>
                    <TableCell>{formatTime(incident.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Pager page={page} pageSize={TABLE_PAGE_SIZE} total={total} noun="incident" onPage={setPage} />
        </>
      )}
    </>
  );
}
