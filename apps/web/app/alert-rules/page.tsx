"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import { SkeletonTable } from "../../components/Skeletons";
import {
  ALERT_METRICS,
  ApiError,
  MAX_CONSECUTIVE_SAMPLES,
  MAX_PRESENCE_THRESHOLD_SECONDS,
  MAX_RULE_NAME_LEN,
  SEVERITIES,
  api,
  type AlertRuleOut,
  type DeviceOut,
  type LabOut,
} from "../../lib/api";
import { SEVERITY_LABEL, canMutate, rowSpine, severityBadge, shortId } from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;

function formatTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

function formatThreshold(metric: string, threshold: number): string {
  return metric === "presence" ? `${threshold}s` : `${threshold}%`;
}

/** Mirror backend `AlertRuleIn` bounds so bad input never leaves the browser. */
function validateFields(input: {
  name: string;
  metric: string;
  thresholdText: string;
  consecutiveText: string;
}): string | null {
  const name = input.name.trim();
  if (name === "" || name.length > MAX_RULE_NAME_LEN) {
    return `Name is required and must be at most ${MAX_RULE_NAME_LEN} characters.`;
  }
  if (!(ALERT_METRICS as readonly string[]).includes(input.metric)) {
    return "Choose a valid metric.";
  }
  const threshold = Number(input.thresholdText);
  if (!Number.isFinite(threshold)) {
    return "Threshold must be a number.";
  }
  if (input.metric === "presence") {
    if (!(threshold >= 1 && threshold <= MAX_PRESENCE_THRESHOLD_SECONDS)) {
      return `Presence threshold must be between 1 and ${MAX_PRESENCE_THRESHOLD_SECONDS} seconds.`;
    }
  } else if (!(threshold >= 0 && threshold <= 100)) {
    return "Percentage threshold must be between 0 and 100.";
  }
  const consecutive = Number(input.consecutiveText);
  if (!Number.isInteger(consecutive) || consecutive < 1 || consecutive > MAX_CONSECUTIVE_SAMPLES) {
    return `Consecutive samples must be a whole number from 1 to ${MAX_CONSECUTIVE_SAMPLES}.`;
  }
  if (input.metric === "presence" && consecutive !== 1) {
    return "Presence rules evaluate a single heartbeat age (consecutive samples must be 1).";
  }
  return null;
}

interface RuleForm {
  labId: string;
  deviceId: string;
  name: string;
  metric: string;
  thresholdText: string;
  consecutiveText: string;
  severity: string;
  isEnabled: boolean;
}

const METRIC_LABEL: Record<string, string> = {
  cpu: "CPU Usage (%)",
  memory: "Memory / RAM Usage (%)",
  disk: "Disk Space Used (%)",
  presence: "Offline / No Check-In (seconds)",
};

const QUICK_TEMPLATES = [
  { label: "High CPU (> 85%)", name: "High CPU Usage (>85%)", metric: "cpu", thresholdText: "85", consecutiveText: "2", severity: "warning" },
  { label: "High RAM (> 90%)", name: "High Memory Usage (>90%)", metric: "memory", thresholdText: "90", consecutiveText: "2", severity: "critical" },
  { label: "Disk Full (> 90%)", name: "Disk Space Low (>90%)", metric: "disk", thresholdText: "90", consecutiveText: "1", severity: "warning" },
  { label: "PC Offline (> 2 min)", name: "Computer Offline (>120s)", metric: "presence", thresholdText: "120", consecutiveText: "1", severity: "warning" },
] as const;

const EMPTY_FORM: RuleForm = {
  labId: "",
  deviceId: "",
  name: "",
  metric: "cpu",
  thresholdText: "90",
  consecutiveText: "1",
  severity: "warning",
  isEnabled: true,
};

export default function AlertRulesPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [labId, setLabId] = useState("");
  const [enabledFilter, setEnabledFilter] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AlertRuleOut[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef(0);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<RuleForm>(EMPTY_FORM);
  const [createDevices, setCreateDevices] = useState<DeviceOut[]>([]);
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<RuleForm>(EMPTY_FORM);
  const [editDevices, setEditDevices] = useState<DeviceOut[]>([]);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [labId, enabledFilter]);

  const mutable = canMutate(auth.user);

  // Labs plus a device-name map for the current filter scope.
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
    async (signal: AbortSignal, myId: number, wantedPage: number) => {
      try {
        const table = await api.alertRules(
          {
            lab_id: labId || undefined,
            is_enabled: enabledFilter === "" ? undefined : enabledFilter === "true",
            page: wantedPage,
            page_size: TABLE_PAGE_SIZE,
          },
          signal
        );
        if (requestId.current !== myId || signal.aborted) return;
        setRows(table.items);
        setTotal(table.total);
        setState("ok");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId.current !== myId) return;
        if (err instanceof ApiError && err.unauthenticated) return; // auth gate redirects
        setMessage(err instanceof Error ? err.message : "Failed to load alert rules.");
        setState("error");
      }
    },
    [labId, enabledFilter]
  );

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const myId = ++requestId.current;
    void load(controller.signal, myId, page);
    return () => {
      requestId.current += 1;
      controller.abort();
    };
  }, [auth.state, load, page]);

  const refresh = useCallback(
    (wantedPage: number) => {
      const controller = new AbortController();
      void load(controller.signal, ++requestId.current, wantedPage);
    },
    [load]
  );

  // Devices for the create form's chosen lab.
  useEffect(() => {
    if (!showCreate || createForm.labId === "") {
      setCreateDevices([]);
      return;
    }
    const controller = new AbortController();
    api
      .devices({ lab_id: createForm.labId, page: 1, page_size: NAME_PAGE_SIZE }, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setCreateDevices(found.items);
      })
      .catch(() => {
        // Device scope stays whole-lab on failure; submit surfaces real errors.
      });
    return () => controller.abort();
  }, [showCreate, createForm.labId]);

  // Devices for the rule being edited (same lab, for the scope selector).
  const editingRule = useMemo(
    () => rows.find((r) => r.id === editingId) ?? null,
    [rows, editingId]
  );
  useEffect(() => {
    if (editingRule === null) {
      setEditDevices([]);
      return;
    }
    const controller = new AbortController();
    api
      .devices({ lab_id: editingRule.lab_id, page: 1, page_size: NAME_PAGE_SIZE }, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setEditDevices(found.items);
      })
      .catch(() => {
        // Scope selector falls back to the current device id on failure.
      });
    return () => controller.abort();
  }, [editingRule]);

  const deviceName = useMemo(() => {
    const map = new Map(devices.map((d) => [d.id, d.hostname]));
    for (const d of [...createDevices, ...editDevices]) map.set(d.id, d.hostname);
    return (id: string | null) => {
      if (id === null) return "All computers in lab";
      return map.get(id) ?? shortId(id);
    };
  }, [devices, createDevices, editDevices]);

  const labName = useMemo(() => {
    const map = new Map(labs.map((l) => [l.id, l.name]));
    return (id: string) => map.get(id) ?? shortId(id);
  }, [labs]);

  function setField(
    setter: React.Dispatch<React.SetStateAction<RuleForm>>,
    key: keyof RuleForm,
    value: string | boolean
  ) {
    setter((prev) => ({ ...prev, [key]: value }));
  }

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    if (createForm.labId === "") {
      setCreateError("Choose a lab.");
      return;
    }
    const problem = validateFields(createForm);
    if (problem !== null) {
      setCreateError(problem);
      return;
    }
    setCreateError("");
    setCreating(true);
    try {
      await api.createAlertRule({
        lab_id: createForm.labId,
        device_id: createForm.deviceId === "" ? undefined : createForm.deviceId,
        name: createForm.name.trim(),
        metric: createForm.metric,
        threshold: Number(createForm.thresholdText),
        consecutive_samples: Number(createForm.consecutiveText),
        severity: createForm.severity,
        is_enabled: createForm.isEnabled,
      });
      setShowCreate(false);
      setCreateForm(EMPTY_FORM);
      setNotice("Alert rule created.");
      setPage(1);
      refresh(1);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not create alert rule.");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(rule: AlertRuleOut) {
    setEditingId(rule.id);
    setEditError("");
    setNotice("");
    setEditForm({
      labId: rule.lab_id,
      deviceId: rule.device_id ?? "",
      name: rule.name,
      metric: rule.metric,
      thresholdText: String(rule.threshold),
      consecutiveText: String(rule.consecutive_samples),
      severity: rule.severity,
      isEnabled: rule.is_enabled,
    });
  }

  async function submitEdit(event: React.FormEvent) {
    event.preventDefault();
    if (editingRule === null || saving) return;
    const problem = validateFields({ ...editForm, name: editForm.name });
    if (problem !== null) {
      setEditError(problem);
      return;
    }
    setEditError("");
    setSaving(true);
    try {
      // Only send fields the user changed; metric/operator/lab are immutable.
      const payload: {
        name?: string;
        device_id?: string;
        threshold?: number;
        consecutive_samples?: number;
        severity?: string;
        is_enabled?: boolean;
      } = {};
      const cleanName = editForm.name.trim();
      if (cleanName !== editingRule.name) payload.name = cleanName;
      if (editForm.deviceId !== "" && editForm.deviceId !== (editingRule.device_id ?? "")) {
        payload.device_id = editForm.deviceId;
      }
      const threshold = Number(editForm.thresholdText);
      if (threshold !== editingRule.threshold) payload.threshold = threshold;
      const consecutive = Number(editForm.consecutiveText);
      if (consecutive !== editingRule.consecutive_samples) payload.consecutive_samples = consecutive;
      if (editForm.severity !== editingRule.severity) payload.severity = editForm.severity;
      if (editForm.isEnabled !== editingRule.is_enabled) payload.is_enabled = editForm.isEnabled;
      const updated = await api.updateAlertRule(editingRule.id, payload);
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditingId(null);
      setNotice("Alert rule updated.");
      refresh(page); // re-apply the active filter set to the new state
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setEditError("That rule no longer exists. The list will refresh.");
        setEditingId(null);
        refresh(page);
      } else {
        setEditError(err instanceof Error ? err.message : "Could not update alert rule.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(rule: AlertRuleOut) {
    if (togglingId !== null) return;
    setTogglingId(rule.id);
    setNotice("");
    try {
      const updated = await api.updateAlertRule(rule.id, { is_enabled: !rule.is_enabled });
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(updated.is_enabled ? "Alert rule enabled." : "Alert rule disabled.");
      refresh(page); // re-apply the active filter set to the new state
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not change rule state.");
    } finally {
      setTogglingId(null);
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

  const totalPages = Math.max(1, Math.ceil(total / TABLE_PAGE_SIZE));
  const filtered = labId !== "" || enabledFilter !== "";

  return (
    <div className="fade-in">
      <h1>Alert Rules</h1>
      <p className="page-sub">
        Set automatic warning limits for CPU, memory, disk space, or offline computers.
      </p>

      {notice !== "" && (
        <div className="box" role="status">
          <p>{notice}</p>
        </div>
      )}

      {state === "loading" && <SkeletonTable columns={7} rows={6} />}
      {state === "error" && (
        <div className="box" role="alert">
          <p>Could not load alert rules.</p>
          <p className="muted">{message}</p>
          <button type="button" className="ghost" onClick={() => refresh(page)}>
            Retry
          </button>
        </div>
      )}
      {state === "ok" && (
        <>
          <div className="row-actions">
            {mutable && !showCreate && (
              <button type="button" className="primary" onClick={() => {
                setShowCreate(true);
                setCreateForm((prev) => ({ ...EMPTY_FORM, labId: labId !== "" ? labId : prev.labId }));
                setCreateError("");
                setNotice("");
              }}>
                New rule
              </button>
            )}
          </div>

          {showCreate && mutable && (
            <section className="panel" aria-label="Create alert rule">
              <h2>Create Alert Rule</h2>
              <div style={{ marginBottom: "14px" }}>
                <p className="muted" style={{ fontSize: "12.5px", margin: "0 0 8px" }}>
                  Quick fill from a common rule (or enter custom values below):
                </p>
                <div className="row-actions">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      className="ghost"
                      onClick={() =>
                        setCreateForm((prev) => ({
                          ...prev,
                          name: tpl.name,
                          metric: tpl.metric,
                          thresholdText: tpl.thresholdText,
                          consecutiveText: tpl.consecutiveText,
                          severity: tpl.severity,
                        }))
                      }
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
              <form onSubmit={(e) => void submitCreate(e)}>
                {createError !== "" && (
                  <p className="error-text" role="alert">
                    {createError}
                  </p>
                )}
                <div className="filters">
                  <div className="field">
                    <span>
                      <label htmlFor="create-lab">Lab</label>
                    </span>
                    <select
                      id="create-lab"
                      value={createForm.labId}
                      onChange={(e) => {
                        setField(setCreateForm, "labId", e.target.value);
                        setField(setCreateForm, "deviceId", "");
                      }}
                    >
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
                      <label htmlFor="create-device">Applies to</label>
                    </span>
                    <select
                      id="create-device"
                      value={createForm.deviceId}
                      onChange={(e) => setField(setCreateForm, "deviceId", e.target.value)}
                    >
                      <option value="">All computers in this lab</option>
                      {createDevices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.hostname}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-name">Rule Name (≤100 chars)</label>
                    </span>
                    <input
                      id="create-name"
                      type="text"
                      maxLength={MAX_RULE_NAME_LEN}
                      placeholder="e.g. High CPU Warning"
                      value={createForm.name}
                      onChange={(e) => setField(setCreateForm, "name", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-metric">What to check</label>
                    </span>
                    <select
                      id="create-metric"
                      value={createForm.metric}
                      onChange={(e) => {
                        setField(setCreateForm, "metric", e.target.value);
                        if (e.target.value === "presence") {
                          setField(setCreateForm, "consecutiveText", "1");
                        }
                      }}
                    >
                      {ALERT_METRICS.map((m) => (
                        <option key={m} value={m}>
                          {METRIC_LABEL[m] ?? m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-threshold">
                        Alert when over{createForm.metric === "presence" ? " (seconds)" : " (%)"}
                      </label>
                    </span>
                    <input
                      id="create-threshold"
                      type="text"
                      inputMode="decimal"
                      value={createForm.thresholdText}
                      onChange={(e) => setField(setCreateForm, "thresholdText", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-consecutive">Checks in a row (1–10)</label>
                    </span>
                    <input
                      id="create-consecutive"
                      type="text"
                      inputMode="numeric"
                      value={createForm.consecutiveText}
                      onChange={(e) => setField(setCreateForm, "consecutiveText", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-severity">Severity</label>
                    </span>
                    <select
                      id="create-severity"
                      value={createForm.severity}
                      onChange={(e) => setField(setCreateForm, "severity", e.target.value)}
                    >
                      {SEVERITIES.map((s) => (
                        <option key={s} value={s}>
                          {SEVERITY_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="create-enabled">Enabled</label>
                    </span>
                    <input
                      id="create-enabled"
                      type="checkbox"
                      checked={createForm.isEnabled}
                      onChange={(e) => setField(setCreateForm, "isEnabled", e.target.checked)}
                    />
                  </div>
                </div>
                <div className="row-actions">
                  <button type="submit" className="primary" disabled={creating}>
                    {creating ? "Creating…" : "Create rule"}
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    disabled={creating}
                    onClick={() => {
                      setShowCreate(false);
                      setCreateError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          {editingRule !== null && mutable && (
            <section className="panel" aria-label={`Edit rule ${editingRule.name}`}>
              <h2>Edit rule: {editingRule.name}</h2>
              <p className="muted">
                Lab, metric, and operator cannot change after creation. Device scope can be
                narrowed to a device but not cleared back to the whole lab.
              </p>
              <form onSubmit={(e) => void submitEdit(e)}>
                {editError !== "" && (
                  <p className="error-text" role="alert">
                    {editError}
                  </p>
                )}
                <div className="filters">
                  <div className="field">
                    <span>
                      <label htmlFor="edit-name">Name (≤100 chars)</label>
                    </span>
                    <input
                      id="edit-name"
                      type="text"
                      maxLength={MAX_RULE_NAME_LEN}
                      value={editForm.name}
                      onChange={(e) => setField(setEditForm, "name", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="edit-device">Device scope</label>
                    </span>
                    <select
                      id="edit-device"
                      value={editForm.deviceId}
                      onChange={(e) => setField(setEditForm, "deviceId", e.target.value)}
                    >
                      {editingRule.device_id === null && (
                        <option value="">Whole lab (no change)</option>
                      )}
                      {editingRule.device_id !== null && (
                        <option value="">Keep {deviceName(editingRule.device_id)}</option>
                      )}
                      {editDevices
                        .filter((d) => d.id !== editingRule.device_id)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.hostname}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="edit-threshold">
                        Threshold
                        {editingRule.metric === "presence" ? " (seconds)" : " (percent)"}
                      </label>
                    </span>
                    <input
                      id="edit-threshold"
                      type="text"
                      inputMode="decimal"
                      value={editForm.thresholdText}
                      onChange={(e) => setField(setEditForm, "thresholdText", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="edit-consecutive">Consecutive samples (1–10)</label>
                    </span>
                    <input
                      id="edit-consecutive"
                      type="text"
                      inputMode="numeric"
                      value={editForm.consecutiveText}
                      onChange={(e) => setField(setEditForm, "consecutiveText", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="edit-severity">Severity</label>
                    </span>
                    <select
                      id="edit-severity"
                      value={editForm.severity}
                      onChange={(e) => setField(setEditForm, "severity", e.target.value)}
                    >
                      {SEVERITIES.map((s) => (
                        <option key={s} value={s}>
                          {SEVERITY_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <span>
                      <label htmlFor="edit-enabled">Enabled</label>
                    </span>
                    <input
                      id="edit-enabled"
                      type="checkbox"
                      checked={editForm.isEnabled}
                      onChange={(e) => setField(setEditForm, "isEnabled", e.target.checked)}
                    />
                  </div>
                </div>
                <div className="row-actions">
                  <button type="submit" className="primary" disabled={saving}>
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    disabled={saving}
                    onClick={() => {
                      setEditingId(null);
                      setEditError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          <div className="filters">
            <div className="field">
              <span>
                <label htmlFor="lab">Lab</label>
              </span>
              <select
                id="lab"
                value={labId}
                onChange={(e) => setLabId(e.target.value)}
              >
                <option value="">All labs</option>
                {labs.map((lab) => (
                  <option key={lab.id} value={lab.id}>
                    {lab.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span>
                <label htmlFor="enabled">State</label>
              </span>
              <select
                id="enabled"
                value={enabledFilter}
                onChange={(e) => setEnabledFilter(e.target.value)}
              >
                <option value="">Enabled and disabled</option>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="panel">
              <p>{filtered ? "No rules match these filters." : "No alert rules exist."}</p>
              {filtered && <p className="muted">Clear a filter to see more rules.</p>}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Lab</th>
                    <th scope="col">Scope</th>
                    <th scope="col">Metric</th>
                    <th scope="col">Threshold</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Samples</th>
                    <th scope="col">State</th>
                    <th scope="col">Updated</th>
                    {mutable && <th scope="col">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((rule) => (
                    <tr key={rule.id} className={rowSpine(rule.is_enabled ? rule.severity : "never_seen")}>
                      <td>{rule.name}</td>
                      <td>{labName(rule.lab_id)}</td>
                      <td>{deviceName(rule.device_id)}</td>
                      <td>
                        {rule.metric} {rule.operator}
                      </td>
                      <td className="num">{formatThreshold(rule.metric, rule.threshold)}</td>
                      <td>
                        <span className={severityBadge(rule.severity)}>
                          {SEVERITY_LABEL[rule.severity] ?? rule.severity}
                        </span>
                      </td>
                      <td className="num">{rule.consecutive_samples}</td>
                      <td>{rule.is_enabled ? "Enabled" : "Disabled"}</td>
                      <td>{formatTime(rule.updated_at)}</td>
                      {mutable && (
                        <td>
                          <button
                            type="button"
                            className="ghost"
                            disabled={togglingId !== null || saving}
                            onClick={() => startEdit(rule)}
                          >
                            Edit
                          </button>{" "}
                          <button
                            type="button"
                            className="ghost"
                            aria-pressed={rule.is_enabled}
                            disabled={togglingId !== null || saving}
                            onClick={() => void toggleEnabled(rule)}
                          >
                            {togglingId === rule.id
                              ? "Saving…"
                              : rule.is_enabled
                                ? "Disable"
                                : "Enable"}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pager">
            <button
              type="button"
              className="ghost"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages} · {total} rule{total === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className="ghost"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
