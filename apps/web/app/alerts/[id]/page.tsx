"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AuthPending,
  ConfirmButton,
  Empty,
  Facts,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  RowsSkeleton,
} from "../../../components/Kit";
import { Button } from "@/components/ui/button";
import {
  ApiError,
  api,
  type AlertOut,
  type AlertRuleOut,
  type DeviceOut,
  formatTime,
} from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import { canMutate, conflictMessage, formatReading, shortId } from "../../../lib/lifecycle";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

export default function AlertDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const auth = useRequireAuth();

  const [alert, setAlert] = useState<AlertOut | null>(null);
  const [rule, setRule] = useState<AlertRuleOut | null>(null);
  const [device, setDevice] = useState<DeviceOut | null>(null);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [actionMessage, setActionMessage] = useState("");
  const [acting, setActing] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const found = await api.alert(id, signal);
        // Rule and computer names are extras; losing one must not hide the alert.
        const [ruleOut, deviceOut] = await Promise.all([
          api.alertRule(found.rule_id, signal).catch(() => null),
          api.device(found.device_id, signal).catch(() => null),
        ]);
        if (requestId.current !== myId || signal.aborted) return;
        setAlert(found);
        setRule(ruleOut);
        setDevice(deviceOut);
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

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const back = (
    <Link href="/alerts" className="link">
      Alerts
    </Link>
  );

  if (state.kind === "not-found")
    return (
      <Empty title="Alert not found">
        It may not exist, or your account may not see its lab. Go back to {back}.
      </Empty>
    );
  if (state.kind === "error") return <LoadError what="this alert" message={state.message} onRetry={refresh} />;
  if (alert === null) return <RowsSkeleton />;

  const canResolve = alert.state === "open" || alert.state === "acknowledged";

  return (
    <>
      <PageHeader
        back={back}
        title={`${rule?.name ?? "Alert"} on ${device?.hostname ?? shortId(alert.device_id)}`}
        sub={
          <span className="flex flex-wrap gap-x-5 gap-y-1 text-foreground">
            <Mark kind={alert.state} />
            <Mark kind={alert.severity} />
          </span>
        }
      >
        {canMutate(auth.user) && alert.state === "open" && (
          <Button type="button" size="sm" disabled={acting} onClick={() => void mutate("acknowledge")}>
            Acknowledge
          </Button>
        )}
        {canMutate(auth.user) && canResolve && (
          <ConfirmButton
            title="Mark this alert as fixed?"
            description="You cannot reopen it. A new alert opens if the limit is crossed again."
            confirm="Mark as fixed"
            disabled={acting}
            onConfirm={() => void mutate("resolve")}
          >
            Mark as fixed
          </ConfirmButton>
        )}
      </PageHeader>

      {actionMessage !== "" && <Notice>{actionMessage}</Notice>}

      <div className="mb-10 flex flex-wrap items-end gap-x-14 gap-y-6 rounded-2xl bg-secondary px-6 py-7 sm:px-8">
        <div>
          <p className="text-muted-foreground">Reading</p>
          <p className="text-[44px] leading-none font-semibold tracking-[-0.035em] tabular-nums">
            {formatReading(alert.triggered_value, rule?.metric)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Limit</p>
          <p className="text-[28px] leading-tight tracking-[-0.03em] text-muted-foreground tabular-nums">
            {formatReading(alert.threshold, rule?.metric)}
          </p>
        </div>
      </div>

      <Facts
        items={[
          [
            "Computer",
            <Link key="pc" href={`/devices/${alert.device_id}`} className="link">
              {device?.hostname ?? "Open computer"}
            </Link>,
          ],
          [
            "Rule",
            rule
              ? `${rule.name}: over ${formatReading(rule.threshold, rule.metric)} for ${rule.consecutive_samples} check${rule.consecutive_samples === 1 ? "" : "s in a row"}`
              : shortId(alert.rule_id),
          ],
          ["Opened", formatTime(alert.opened_at)],
          [
            "Acknowledged",
            alert.acknowledged_at === null
              ? "Not yet"
              : `${formatTime(alert.acknowledged_at)} by ${shortId(alert.acknowledged_by)}`,
          ],
          [
            "Resolved",
            alert.resolved_at === null
              ? "Not yet"
              : `${formatTime(alert.resolved_at)}${alert.resolved_by === null ? " (automatic recovery)" : ` by ${shortId(alert.resolved_by)}`}`,
          ],
        ]}
      />
    </>
  );
}
