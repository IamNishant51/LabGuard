"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AuthPending,
  Choice,
  Empty,
  Field,
  FormSheet,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  Pager,
  RowsSkeleton,
  byHost,
  byLabel,
  byName,
  type Option,
} from "../../components/Kit";
import { useRequireAuth } from "../../lib/auth";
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
import { SEVERITY_LABEL, canMutate, shortId } from "../../lib/lifecycle";

const TABLE_PAGE_SIZE = 25;
const NAME_PAGE_SIZE = 100;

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

const METRIC_SHORT: Record<string, string> = {
  cpu: "CPU",
  memory: "Memory",
  disk: "Disk",
  presence: "No check-in",
};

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

type SetRuleForm = React.Dispatch<React.SetStateAction<RuleForm>>;

/** The fields shared by the create and edit forms. Lab and metric are fixed once created. */
function RuleFields({
  prefix,
  form,
  setForm,
  labs,
  deviceOptions,
}: {
  prefix: "create" | "edit";
  form: RuleForm;
  setForm: SetRuleForm;
  labs: LabOut[];
  deviceOptions: Option[];
}) {
  const set = (patch: Partial<RuleForm>) => setForm((prev) => ({ ...prev, ...patch }));
  const id = (field: string) => `${prefix}-${field}`;
  const creating = prefix === "create";
  const presence = form.metric === "presence";
  return (
    <>
      {creating && (
        <Field id={id("lab")} label="Lab">
          <Choice
            id={id("lab")}
            value={form.labId}
            placeholder="Choose a lab"
            options={byName(labs)}
            onChange={(value) => set({ labId: value, deviceId: "" })}
          />
        </Field>
      )}
      <Field id={id("name")} label="Name">
        <Input
          id={id("name")}
          maxLength={MAX_RULE_NAME_LEN}
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Field>
      <Field id={id("device")} label="Applies to">
        <Choice
          id={id("device")}
          value={form.deviceId}
          options={deviceOptions}
          onChange={(value) => set({ deviceId: value })}
        />
      </Field>
      {creating && (
        <Field id={id("metric")} label="What to check">
          <Choice
            id={id("metric")}
            value={form.metric}
            options={ALERT_METRICS.map((m) => [m, METRIC_LABEL[m] ?? m] as const)}
            onChange={(value) =>
              set(value === "presence" ? { metric: value, consecutiveText: "1" } : { metric: value })
            }
          />
        </Field>
      )}
      <Field id={id("threshold")} label={`Alert when over (${presence ? "seconds" : "%"})`}>
        <Input
          id={id("threshold")}
          inputMode="decimal"
          value={form.thresholdText}
          onChange={(e) => set({ thresholdText: e.target.value })}
        />
      </Field>
      <Field
        id={id("consecutive")}
        label="Checks in a row"
        hint={presence ? "Must be 1 for check-in rules." : `1 to ${MAX_CONSECUTIVE_SAMPLES}.`}
      >
        <Input
          id={id("consecutive")}
          inputMode="numeric"
          value={form.consecutiveText}
          onChange={(e) => set({ consecutiveText: e.target.value })}
        />
      </Field>
      <Field id={id("severity")} label="Severity">
        <Choice
          id={id("severity")}
          value={form.severity}
          options={byLabel(SEVERITY_LABEL)}
          onChange={(value) => set({ severity: value })}
        />
      </Field>
      <Field id={id("enabled")} label="Enabled">
        <Switch
          id={id("enabled")}
          checked={form.isEnabled}
          onCheckedChange={(checked) => set({ isEnabled: checked })}
        />
      </Field>
    </>
  );
}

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
  const [noticeBad, setNoticeBad] = useState(false);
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

  function showNotice(text: string, bad = false) {
    setNotice(text);
    setNoticeBad(bad);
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
      showNotice("Alert rule created.");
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
      showNotice("Alert rule updated.");
      refresh(page); // re-apply the active filter set to the new state
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // The sheet closes, so say it on the page.
        showNotice("That rule no longer exists. The list will refresh.", true);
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
      showNotice(updated.is_enabled ? "Alert rule enabled." : "Alert rule disabled.");
      refresh(page); // re-apply the active filter set to the new state
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not change rule state.", true);
    } finally {
      setTogglingId(null);
    }
  }

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const filtered = labId !== "" || enabledFilter !== "";
  const busy = togglingId !== null || saving;

  function openCreate() {
    setShowCreate(true);
    setCreateForm((prev) => ({ ...EMPTY_FORM, labId: labId !== "" ? labId : prev.labId }));
    setCreateError("");
    setNotice("");
  }

  const createDeviceOptions: Option[] = [["", "All computers in this lab"], ...byHost(createDevices)];
  const editDeviceOptions: Option[] =
    editingRule === null
      ? []
      : [
          [
            "",
            editingRule.device_id === null
              ? "Whole lab (no change)"
              : `Keep ${deviceName(editingRule.device_id)}`,
          ],
          ...byHost(editDevices.filter((d) => d.id !== editingRule.device_id)),
        ];

  return (
    <div className="fade-in">
      <PageHeader title="Alert rules" sub="Limits for CPU, memory, disk space and offline computers.">
        {mutable && state === "ok" && (
          <Button size="sm" onClick={openCreate}>
            New rule
          </Button>
        )}
      </PageHeader>

      {notice !== "" && <Notice tone={noticeBad ? "bad" : "info"}>{notice}</Notice>}

      <div className="mb-5 flex flex-wrap gap-2">
        <Choice
          id="lab"
          label="Lab"
          filter
          value={labId}
          onChange={setLabId}
          options={[["", "All labs"], ...byName(labs)]}
        />
        <Choice
          id="enabled"
          label="State"
          filter
          value={enabledFilter}
          onChange={setEnabledFilter}
          options={[
            ["", "Enabled and disabled"],
            ["true", "Enabled"],
            ["false", "Disabled"],
          ]}
        />
      </div>

      {state === "loading" && <RowsSkeleton />}
      {state === "error" && <LoadError what="alert rules" message={message} onRetry={() => refresh(page)} />}
      {state === "ok" && (
        <>
          {rows.length === 0 ? (
            <Empty title={filtered ? "No rules match these filters." : "No alert rules yet."}>
              {filtered ? "Clear a filter to see more rules." : "Without a rule, nothing raises an alert."}
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Name</TableHead>
                  <TableHead scope="col" className="max-sm:hidden">Lab</TableHead>
                  <TableHead scope="col" className="max-sm:hidden">Applies to</TableHead>
                  <TableHead scope="col">Alert when</TableHead>
                  <TableHead scope="col" className="max-sm:hidden">Severity</TableHead>
                  <TableHead scope="col">State</TableHead>
                  {mutable && (
                    <TableHead scope="col">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell className="font-medium">{rule.name}</TableCell>
                    <TableCell className="max-sm:hidden">{labName(rule.lab_id)}</TableCell>
                    <TableCell className="max-sm:hidden">{deviceName(rule.device_id)}</TableCell>
                    <TableCell>
                      {METRIC_SHORT[rule.metric] ?? rule.metric} over{" "}
                      {formatThreshold(rule.metric, rule.threshold)}
                      {rule.metric !== "presence" &&
                        `, ${rule.consecutive_samples} check${rule.consecutive_samples === 1 ? "" : "s"} in a row`}
                    </TableCell>
                    <TableCell className="max-sm:hidden">
                      <Mark kind={rule.severity} />
                    </TableCell>
                    <TableCell>
                      {mutable ? (
                        <Switch
                          aria-label={`${rule.name} enabled`}
                          checked={rule.is_enabled}
                          disabled={busy}
                          onCheckedChange={() => void toggleEnabled(rule)}
                        />
                      ) : (
                        <Mark kind={rule.is_enabled ? "enabled" : "disabled"} />
                      )}
                    </TableCell>
                    {mutable && (
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => startEdit(rule)}>
                          Edit
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {total > 0 && (
            <Pager page={page} pageSize={TABLE_PAGE_SIZE} total={total} noun="rule" onPage={setPage} />
          )}
        </>
      )}

      <FormSheet
        open={showCreate && mutable}
        onOpenChange={(open) => {
          if (open || creating) return;
          setShowCreate(false);
          setCreateError("");
        }}
        title="New rule"
      >
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Quick fill">
          {QUICK_TEMPLATES.map((tpl) => (
            <Button
              key={tpl.label}
              type="button"
              variant="secondary"
              size="sm"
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
            </Button>
          ))}
        </div>
        <form className="grid gap-5" onSubmit={(e) => void submitCreate(e)}>
          {createError !== "" && <Notice tone="bad">{createError}</Notice>}
          <RuleFields
            prefix="create"
            form={createForm}
            setForm={setCreateForm}
            labs={labs}
            deviceOptions={createDeviceOptions}
          />
          <Button type="submit" size="sm" className="justify-self-start" disabled={creating}>
            {creating ? "Creating…" : "Create rule"}
          </Button>
        </form>
      </FormSheet>

      <FormSheet
        open={editingRule !== null && mutable}
        onOpenChange={(open) => {
          if (open || saving) return;
          setEditingId(null);
          setEditError("");
        }}
        title={editingRule === null ? "Edit rule" : `Edit ${editingRule.name}`}
        description="Lab and metric cannot change after creation. A rule can be narrowed to one computer, but not widened back to the whole lab."
      >
        <form className="grid gap-5" onSubmit={(e) => void submitEdit(e)}>
          {editError !== "" && <Notice tone="bad">{editError}</Notice>}
          <RuleFields
            prefix="edit"
            form={editForm}
            setForm={setEditForm}
            labs={labs}
            deviceOptions={editDeviceOptions}
          />
          <Button type="submit" size="sm" className="justify-self-start" disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </FormSheet>
    </div>
  );
}
