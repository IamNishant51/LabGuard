"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import {
  AuthPending,
  Choice,
  CountTabs,
  Empty,
  Field,
  FormSheet,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  Pager,
  RowsSkeleton,
  SearchInput,
  byName,
} from "../../components/Kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ApiError,
  ageString,
  api,
  parseServerTime,
  type DeviceOut,
  type LabOut,
} from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { STATUS_LABEL, deviceStatus, type DeviceStatus } from "../../lib/status";
import { canMutate } from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const REFRESH_MS = 30_000;

type StatusFilter = "" | DeviceStatus;

function statusOf(device: DeviceOut, nowMs: number): DeviceStatus {
  return deviceStatus(parseServerTime(device.last_seen_at), nowMs);
}

export default function DevicesPage() {
  return (
    <Suspense fallback={null}>
      <DevicesView />
    </Suspense>
  );
}

function DevicesView() {
  const auth = useRequireAuth();
  // The overview links here with ?status= and ?lab= already chosen.
  const params = useSearchParams();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState(params.get("lab") ?? "");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const wanted = params.get("status") ?? "";
    return wanted in STATUS_LABEL ? (wanted as DeviceStatus) : "";
  });
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<DeviceOut[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<DeviceStatus, number>>({
    online: 0,
    stale: 0,
    offline: 0,
    never_seen: 0,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // M9 registration form (server enforces lab-manager rights).
  const [regLabId, setRegLabId] = useState("");
  const [regHostname, setRegHostname] = useState("");
  const [regDisplayName, setRegDisplayName] = useState("");
  const [regError, setRegError] = useState("");
  const [regMessage, setRegMessage] = useState("");
  const [regCreatedId, setRegCreatedId] = useState("");
  const [registering, setRegistering] = useState(false);
  const [adding, setAdding] = useState(false);

  const requestId = useRef(0);
  const pollController = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, labId, activeFilter, statusFilter]);

  const labName = useMemo(() => {
    const map = new Map(labs.map((lab) => [lab.id, lab.name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [labs]);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      void refreshKey; // registration trigger: a new value re-runs this load
      try {
        const [labsPage, table, summary] = await Promise.all([
          api.labs(100, signal),
          api.devices(
            {
              lab_id: labId || undefined,
              q: debouncedQuery || undefined,
              is_active:
                activeFilter === "" ? undefined : activeFilter === "true",
              status: statusFilter || undefined,
              page,
              page_size: TABLE_PAGE_SIZE,
            },
            signal
          ),
          api.summary(labId || undefined, signal),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setLabs(labsPage.items);
        setRows(table.items);
        setTotal(table.total);
        setCounts({
          online: summary.devices.online,
          stale: summary.devices.stale,
          offline: summary.devices.offline,
          never_seen: summary.devices.never_seen,
        });
        setNowMs(Date.now());
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load devices.");
        setState("error");
      }
    },
    [labId, debouncedQuery, activeFilter, statusFilter, page, refreshKey]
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

  async function registerDevice(event: React.FormEvent) {
    event.preventDefault();
    setRegError("");
    setRegMessage("");
    setRegCreatedId("");
    if (regLabId === "") {
      setRegError("Choose a lab.");
      return;
    }
    setRegistering(true);
    try {
      const created = await api.createDevice({
        lab_id: regLabId,
        hostname: regHostname,
        display_name: regDisplayName.trim() === "" ? undefined : regDisplayName,
      });
      setRegHostname("");
      setRegDisplayName("");
      setRegCreatedId(created.id);
      setRegMessage(`${created.hostname} added.`);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : "Could not register the device.");
    } finally {
      setRegistering(false);
    }
  }

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const filtered =
    query !== "" || labId !== "" || activeFilter !== "" || statusFilter !== "";

  return (
    <>
      <PageHeader title="Computers" sub="A PC's status comes from the time since it last checked in.">
        {canMutate(auth.user) && (
          <Button type="button" size="sm" onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden="true" />
            Add computer
          </Button>
        )}
      </PageHeader>

      <FormSheet
        open={adding}
        onOpenChange={(open) => {
          setAdding(open);
          setRegError("");
          setRegMessage("");
          setRegCreatedId("");
        }}
        title="Add a lab computer"
        description={
          <>
            To see a PC&apos;s name, run <code>hostname</code> in its Command Prompt or terminal.
          </>
        }
      >
        {regError !== "" && <Notice tone="bad">{regError}</Notice>}
        {regMessage !== "" && (
          <Notice title={regMessage}>
            Next,{" "}
            <Link href={`/devices/${regCreatedId}`} className="link">
              open its page to get the setup key
            </Link>
            .
          </Notice>
        )}
        <form className="grid gap-5" onSubmit={(e) => void registerDevice(e)}>
          <Field id="reg-lab" label="Lab">
            <Choice
              id="reg-lab"
              value={regLabId}
              onChange={setRegLabId}
              placeholder="Choose a lab"
              options={byName(labs)}
            />
          </Field>
          <Field id="reg-hostname" label="Computer name">
            <Input
              id="reg-hostname"
              maxLength={255}
              placeholder="lab1-pc-01"
              value={regHostname}
              onChange={(e) => setRegHostname(e.target.value)}
              required
            />
          </Field>
          <Field id="reg-display" label="Label (optional)">
            <Input
              id="reg-display"
              maxLength={255}
              placeholder="Front row, seat 1"
              value={regDisplayName}
              onChange={(e) => setRegDisplayName(e.target.value)}
            />
          </Field>
          <Button type="submit" size="sm" className="mt-1 justify-self-start" disabled={registering}>
            {registering ? "Adding…" : "Add computer"}
          </Button>
        </form>
      </FormSheet>

      {state === "loading" && <RowsSkeleton rows={8} />}
      {state === "error" && <LoadError what="computers" message={message} onRetry={runLoad} />}
      {state === "ok" && (
        <>
          <CountTabs
            label="Filter computers by status"
            items={(Object.keys(STATUS_LABEL) as DeviceStatus[]).map((kind) => ({ kind, count: counts[kind] }))}
            value={statusFilter}
            onPick={(kind) => setStatusFilter(kind as StatusFilter)}
          />

          <div className="mb-5 flex flex-wrap gap-2">
            <SearchInput
              id="q"
              aria-label="Search by name or label"
              placeholder="Search name or label"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Choice
              id="lab"
              label="Lab"
              filter
              value={labId}
              onChange={setLabId}
              options={[["", "All labs"], ...byName(labs)]}
            />
            <Choice
              id="active"
              label="Monitoring"
              filter
              value={activeFilter}
              onChange={(value) => setActiveFilter(value as "" | "true" | "false")}
              options={[
                ["", "Enabled and disabled"],
                ["true", "Enabled only"],
                ["false", "Disabled only"],
              ]}
            />
          </div>

          {rows.length === 0 ? (
            filtered ? (
              <Empty title="No computers match">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setQuery("");
                    setLabId("");
                    setActiveFilter("");
                    setStatusFilter("");
                  }}
                >
                  Clear filters
                </Button>
              </Empty>
            ) : (
              <Empty title="No computers yet">
                {labs.length === 0
                  ? "An admin has to create a lab first, on the Admin page."
                  : "Choose “Add computer”, pick a lab and type the PC's name."}
              </Empty>
            )
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Computer</TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col">Last check-in</TableHead>
                  <TableHead scope="col">Lab</TableHead>
                  <TableHead scope="col">Operating system</TableHead>
                  <TableHead scope="col">Agent</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((device) => (
                  <TableRow key={device.id}>
                    <TableCell>
                      <Link href={`/devices/${device.id}`} className="row-link">
                        {device.hostname}
                      </Link>
                      {device.display_name && (
                        <span className="block text-[13px] text-muted-foreground">{device.display_name}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="flex gap-4">
                        <Mark kind={statusOf(device, nowMs)} />
                        {!device.is_active && <Mark kind="disabled" />}
                      </span>
                    </TableCell>
                    <TableCell>{ageString(parseServerTime(device.last_seen_at), nowMs)}</TableCell>
                    <TableCell>{labName(device.lab_id)}</TableCell>
                    <TableCell>{device.platform ?? "—"}</TableCell>
                    <TableCell>{device.agent_version ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Pager page={page} pageSize={TABLE_PAGE_SIZE} total={total} noun="computer" onPage={setPage} />
        </>
      )}
    </>
  );
}
