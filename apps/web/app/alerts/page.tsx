"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AuthPending,
  Choice,
  CountTabs,
  Empty,
  LoadError,
  Mark,
  Notice,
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
  type AlertOut,
  type AlertRuleOut,
  type DeviceOut,
  type LabOut,
  formatTime,
} from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { SEVERITY_LABEL, canMutate, formatReading, shortId } from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;
const REFRESH_MS = 30_000;

export default function AlertsPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [rules, setRules] = useState<Map<string, AlertRuleOut>>(new Map());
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
  const pollController = useRef<AbortController | null>(null);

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
        setRules(new Map(rulesPage.items.map((r) => [r.id, r])));
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Name maps are a nicety; the table load below reports real errors.
      });
    return () => controller.abort();
  }, [auth.state, labId]);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const [table, summary] = await Promise.all([
          api.alerts({ ...scope, state: stateFilter || undefined, page, page_size: TABLE_PAGE_SIZE }, signal),
          api.summary(labId || undefined, signal),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setRows(table.items);
        setTotal(table.total);
        setCounts({ ...summary.alerts });
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load alerts.");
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

  const deviceName = useMemo(() => {
    const map = new Map(devices.map((d) => [d.id, d.hostname]));
    return (id: string) => map.get(id) ?? shortId(id);
  }, [devices]);

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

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
      runLoad();
    } catch (err) {
      setSweepError(err instanceof Error ? err.message : "Could not run presence sweep.");
    } finally {
      setSweepBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Alerts"
        sub="One opens when a computer crosses a limit, and clears when it recovers."
      >
        {canMutate(auth.user) && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={sweepBusy || !canSweep}
            title={canSweep ? undefined : "Choose a lab below first to check its computers."}
            onClick={() => void runSweep()}
          >
            {sweepBusy ? "Checking…" : "Check for offline PCs now"}
          </Button>
        )}
      </PageHeader>
      {sweepError !== "" && <Notice tone="bad">{sweepError}</Notice>}
      {sweepStatus !== "" && <Notice>{sweepStatus}</Notice>}

      {state === "loading" && <RowsSkeleton rows={8} />}
      {state === "error" && <LoadError what="alerts" message={message} onRetry={runLoad} />}
      {state === "ok" && (
        <>
          <CountTabs
            label="Filter alerts by state"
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
                setRuleId("");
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
              id="rule"
              label="Rule"
              filter
              value={ruleId}
              onChange={setRuleId}
              options={[["", "All rules"], ...byName(Array.from(rules.values()))]}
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
            <Empty title={filtered ? "No alerts match" : "No alerts so far"}>
              {filtered ? (
                "Clear a filter to see more alerts."
              ) : (
                <>
                  Limits are set in{" "}
                  <Link href="/alert-rules" className="link">
                    Alert rules
                  </Link>
                  . Without a rule, nothing raises an alert.
                </>
              )}
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Alert</TableHead>
                  <TableHead scope="col">State</TableHead>
                  <TableHead scope="col">Computer</TableHead>
                  <TableHead scope="col">Reading</TableHead>
                  <TableHead scope="col">Severity</TableHead>
                  <TableHead scope="col">Opened</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((alert) => (
                  <TableRow key={alert.id}>
                    <TableCell>
                      <Link href={`/alerts/${alert.id}`} className="row-link">
                        {rules.get(alert.rule_id)?.name ?? `Alert ${shortId(alert.id)}`}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Mark kind={alert.state} />
                    </TableCell>
                    <TableCell>
                      <Link href={`/devices/${alert.device_id}`} className="row-link font-normal">
                        {deviceName(alert.device_id)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {formatReading(alert.triggered_value, rules.get(alert.rule_id)?.metric)}
                    </TableCell>
                    <TableCell>
                      <Mark kind={alert.severity} />
                    </TableCell>
                    <TableCell>{formatTime(alert.opened_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Pager page={page} pageSize={TABLE_PAGE_SIZE} total={total} noun="alert" onPage={setPage} />
        </>
      )}
    </>
  );
}
