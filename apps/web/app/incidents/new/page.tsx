"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useRequireAuth } from "../../../components/TopBar";
import {
  ApiError,
  SEVERITIES,
  api,
  type AlertOut,
  type DeviceOut,
  type LabOut,
} from "../../../lib/api";
import { SEVERITY_LABEL, STATE_LABEL, canMutate, shortId } from "../../../lib/lifecycle";

function formatLocalTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  return Number.isNaN(ms) ? value : new Date(ms).toLocaleString();
}

export default function NewIncidentPage() {
  const auth = useRequireAuth();
  const router = useRouter();

  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labId, setLabId] = useState("");
  const [alerts, setAlerts] = useState<AlertOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [ruleNames, setRuleNames] = useState<Map<string, string>>(new Map());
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
        setRuleNames(new Map(rulesPage.items.map((r) => [r.id, r.name])));
        setSelected(new Set());
        setAlertsState("idle");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.unauthenticated) return;
        setAlertsState("error");
      });
    return () => controller.abort();
  }, [auth.state, labId]);

  const deviceNames = useMemo(
    () => new Map(devices.map((d) => [d.id, d.hostname])),
    [devices]
  );

  function alertLabel(a: AlertOut): string {
    const rule = ruleNames.get(a.rule_id) ?? shortId(a.rule_id);
    const host = deviceNames.get(a.device_id) ?? shortId(a.device_id);
    const stateLabel = STATE_LABEL[a.state] ?? a.state;
    const sevLabel = SEVERITY_LABEL[a.severity] ?? a.severity;
    const value = a.triggered_value === null ? "no value" : a.triggered_value;
    return `${rule} · ${host} · ${stateLabel} · ${sevLabel} · ${value} · ${formatLocalTime(a.opened_at)}`;
  }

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

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );

  if (!canMutate(auth.user))
    return (
      <div className="panel">
        <p>Viewers cannot create incidents.</p>
        <p className="muted">
          <Link href="/incidents">Back to incidents</Link>
        </p>
      </div>
    );

  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/incidents">Incidents</Link> / New
      </p>
      <h1>Create Problem Ticket</h1>
      <p className="page-sub">
        Pick a lab, give the issue a clear title, and select 1 or more alerts to group together.
      </p>

      <form onSubmit={(e) => void submit(e)}>
        {formError !== "" && (
          <div className="box" role="alert">
            <p>{formError}</p>
          </div>
        )}
        {submitError !== "" && (
          <div className="box" role="alert">
            <p>Could not create incident.</p>
            <p className="muted">{submitError}</p>
          </div>
        )}

        <div className="field">
          <span>
            <label htmlFor="lab">Lab</label>
          </span>
          <select id="lab" value={labId} onChange={(e) => setLabId(e.target.value)}>
            <option value="">Choose a lab…</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <span>
            <label htmlFor="title">Title (≤200 chars)</label>
          </span>
          <input
            id="title"
            type="text"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="field">
          <span>
            <label htmlFor="description">Description (optional, ≤2000 chars)</label>
          </span>
          <textarea
            id="description"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="field">
          <span>
            <label htmlFor="severity">Severity</label>
          </span>
          <select id="severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        <fieldset>
          <legend>Alerts ({selected.size} selected)</legend>
          {labId === "" && <p className="muted">Choose a lab to list its alerts.</p>}
          {labId !== "" && alertsState === "loading" && <p>Loading alerts…</p>}
          {labId !== "" && alertsState === "error" && (
            <p className="muted">Could not load alerts for this lab.</p>
          )}
          {labId !== "" && alertsState === "idle" && alerts.length === 0 && (
            <p className="muted">
              No ungrouped alerts in this lab right now. Alerts appear here automatically when a
              computer crosses a rule limit (<Link href="/alerts">view all alerts</Link>).
            </p>
          )}
          {alertsState === "idle" &&
            alerts.map((a) => (
              <div key={a.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => toggle(a.id)}
                  />{" "}
                  {alertLabel(a)}
                </label>
              </div>
            ))}
        </fieldset>

        <div className="row-actions" style={{ marginTop: "20px" }}>
          <button type="submit" className="primary" disabled={submitting}>
            {submitting ? "Creating incident…" : "Create incident"}
          </button>
          <Link href="/incidents" className="btn-primary ghost" style={{ background: "transparent", color: "var(--fg)" }}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
