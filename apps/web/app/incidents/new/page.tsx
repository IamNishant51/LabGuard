"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AuthPending,
  Choice,
  Empty,
  Field,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  RowsSkeleton,
  byLabel,
  byName,
} from "../../../components/Kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ApiError,
  api,
  type AlertOut,
  type AlertRuleOut,
  type DeviceOut,
  type LabOut,
  formatTime,
} from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import { SEVERITY_LABEL, canMutate, formatReading, shortId } from "../../../lib/lifecycle";

export default function NewIncidentPage() {
  const auth = useRequireAuth();
  const router = useRouter();

  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState("");
  const [alerts, setAlerts] = useState<AlertOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [rules, setRules] = useState<Map<string, AlertRuleOut>>(new Map());
  const [retry, setRetry] = useState(0);
  const [alertsState, setAlertsState] = useState<"idle" | "loading" | "error">("idle");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<string>("warning");
  const [formError, setFormError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    api
      .labs(100, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setLabs(page.items);
      })
      .catch(() => {
        // Labs failure surfaces when alerts load; keep the page usable.
      });
    return () => controller.abort();
  }, [auth.state]);

  useEffect(() => {
    if (auth.state !== "ok" || labId === "") {
      setAlerts([]);
      setSelected(new Set());
      return;
    }
    const controller = new AbortController();
    setAlertsState("loading");
    Promise.all([
      api.alerts({ lab_id: labId, unattached: true, page: 1, page_size: 100 }, controller.signal),
      api.devices({ lab_id: labId, page: 1, page_size: 100 }, controller.signal),
      api.alertRules({ lab_id: labId, page: 1, page_size: 100 }, controller.signal),
    ])
      .then(([page, devicesPage, rulesPage]) => {
        if (controller.signal.aborted) return;
        setAlerts(page.items);
        setDevices(devicesPage.items);
        setRules(new Map(rulesPage.items.map((r) => [r.id, r])));
        setSelected(new Set());
        setAlertsState("idle");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.unauthenticated) return;
        setAlertsState("error");
      });
    return () => controller.abort();
  }, [auth.state, labId, retry]);

  const deviceNames = useMemo(
    () => new Map(devices.map((d) => [d.id, d.hostname])),
    [devices]
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 100) next.add(id);
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (labId === "") {
      setFormError("Choose a lab.");
      return;
    }
    if (cleanTitle === "" || cleanTitle.length > 200) {
      setFormError("Title is required and must be at most 200 characters.");
      return;
    }
    if (cleanDescription.length > 2000) {
      setFormError("Description must be at most 2000 characters.");
      return;
    }
    if (selected.size < 1 || selected.size > 100) {
      setFormError("Select between 1 and 100 alerts.");
      return;
    }
    setFormError("");
    setSubmitError("");
    setSubmitting(true);
    try {
      // Server response carries the real id; never fabricate it.
      const created = await api.createIncident({
        lab_id: labId,
        title: cleanTitle,
        description: cleanDescription === "" ? undefined : cleanDescription,
        severity,
        alert_ids: Array.from(selected),
      });
      router.push(`/incidents/${created.id}`);
    } catch (err) {
      if (err instanceof Error) setSubmitError(err.message);
      else setSubmitError("Could not create incident.");
      setSubmitting(false);
    }
  }

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const back = (
    <Link href="/incidents" className="link">
      Incidents
    </Link>
  );

  if (!canMutate(auth.user))
    return <Empty title="Viewers cannot create incidents">Go back to {back}.</Empty>;

  return (
    <>
      <PageHeader back={back} title="New incident" sub="Name the problem and tick the alerts that belong to it." />

      <form
        className="grid gap-x-16 gap-y-8 xl:grid-cols-[420px_minmax(0,1fr)]"
        onSubmit={(e) => void submit(e)}
      >
        <div className="grid content-start gap-5">
          {formError !== "" && <Notice tone="bad">{formError}</Notice>}
          {submitError !== "" && (
            <Notice tone="bad" title="Could not create the incident.">
              {submitError}
            </Notice>
          )}
          <Field id="lab" label="Lab">
            <Choice id="lab" value={labId} onChange={setLabId} placeholder="Choose a lab" options={byName(labs)} />
          </Field>
          <Field id="title" label="Title">
            <Input id="title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field id="description" label="Description (optional)">
            <Textarea
              id="description"
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field id="severity" label="Severity">
            <Choice id="severity" value={severity} onChange={setSeverity} options={byLabel(SEVERITY_LABEL)} />
          </Field>
        </div>

        <fieldset className="min-w-0">
          <legend className="mb-3 text-[18px] font-semibold tracking-[-0.02em]">
            Alerts <span className="font-normal text-muted-foreground">{selected.size} selected</span>
          </legend>
          {labId === "" && <Empty title="Choose a lab first">Its alerts are listed here.</Empty>}
          {labId !== "" && alertsState === "loading" && <RowsSkeleton rows={4} />}
          {labId !== "" && alertsState === "error" && (
            <LoadError what="alerts for this lab" message="" onRetry={() => setRetry((n) => n + 1)} />
          )}
          {labId !== "" && alertsState === "idle" && alerts.length === 0 && (
            <Empty title="No free alerts in this lab">
              Alerts already in an incident are{" "}
              <Link href="/alerts" className="link">
                on the Alerts page
              </Link>
              .
            </Empty>
          )}
          {alertsState === "idle" && alerts.length > 0 && (
            <div className="-mx-3 grid gap-1">
              {alerts.map((a) => {
                const rule = rules.get(a.rule_id);
                return (
                  <label
                    key={a.id}
                    className="check-row flex cursor-pointer items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-secondary has-data-[state=checked]:bg-secondary"
                  >
                    <Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggle(a.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{rule?.name ?? shortId(a.rule_id)}</span>
                      <span className="block text-muted-foreground">
                        {deviceNames.get(a.device_id) ?? shortId(a.device_id)}, read{" "}
                        {formatReading(a.triggered_value, rule?.metric)}, {formatTime(a.opened_at)}
                      </span>
                    </span>
                    <Mark kind={a.state} className="max-sm:hidden" />
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <div className="flex gap-2 xl:col-span-2">
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? "Creating…" : "Create incident"}
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/incidents">Cancel</Link>
          </Button>
        </div>
      </form>
    </>
  );
}
