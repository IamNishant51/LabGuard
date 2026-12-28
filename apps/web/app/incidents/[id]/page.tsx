"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AuthPending,
  Choice,
  ConfirmButton,
  Empty,
  Facts,
  Field,
  FormSheet,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  RowsSkeleton,
  byLabel,
} from "../../../components/Kit";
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
import { Textarea } from "@/components/ui/textarea";
import {
  ApiError,
  api,
  type AlertOut,
  type AlertRuleOut,
  type IncidentDetailOut,
  type IncidentUpdate,
  formatTime,
} from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  conflictMessage,
  formatReading,
  shortId,
} from "../../../lib/lifecycle";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

type AlertContext = { rules: Map<string, AlertRuleOut>; hosts: Map<string, string> };

export default function IncidentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const auth = useRequireAuth();

  const [incident, setIncident] = useState<IncidentDetailOut | null>(null);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [actionMessage, setActionMessage] = useState("");
  const [acting, setActing] = useState(false);
  const [notes, setNotes] = useState("");
  const [showAttach, setShowAttach] = useState(false);
  const [candidates, setCandidates] = useState<AlertOut[]>([]);
  const [candidatesState, setCandidatesState] = useState<"idle" | "loading" | "error">("idle");
  const [candidateId, setCandidateId] = useState("");
  const [context, setContext] = useState<AlertContext>({ rules: new Map(), hosts: new Map() });
  const [showEdit, setShowEdit] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSeverity, setEditSeverity] = useState("");
  const requestId = useRef(0);

  const load = useCallback(
    async (signal: AbortSignal, myId: number) => {
      try {
        const found = await api.incident(id, signal);
        if (requestId.current !== myId || signal.aborted) return;
        setIncident(found);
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
          message: err instanceof Error ? err.message : "Failed to load incident.",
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

  // Rule and computer names for the alerts here; ids stay readable without them.
  const labId = incident?.lab_id;
  useEffect(() => {
    if (labId === undefined) return;
    const controller = new AbortController();
    const query = { lab_id: labId, page: 1, page_size: 100 };
    Promise.all([api.alertRules(query, controller.signal), api.devices(query, controller.signal)])
      .then(([rules, devices]) =>
        setContext({
          rules: new Map(rules.items.map((r) => [r.id, r])),
          hosts: new Map(devices.items.map((d) => [d.id, d.hostname])),
        })
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [labId]);

  const hostName = (a: AlertOut) => context.hosts.get(a.device_id) ?? shortId(a.device_id);
  const ruleName = (a: AlertOut) => context.rules.get(a.rule_id)?.name ?? shortId(a.rule_id);
  const reading = (a: AlertOut) =>
    formatReading(a.triggered_value, context.rules.get(a.rule_id)?.metric);

  const attachedIds = useMemo(
    () => new Set((incident?.alerts ?? []).map((a) => a.id)),
    [incident]
  );

  async function openAttach() {
    if (incident === null || acting) return;
    setShowAttach(true);
    setCandidatesState("loading");
    try {
      const page = await api.alerts({
        lab_id: incident.lab_id,
        unattached: true,
        page: 1,
        page_size: 100,
      });
      setCandidates(page.items.filter((a) => !attachedIds.has(a.id)));
      setCandidateId("");
      setCandidatesState("idle");
    } catch (err) {
      if (err instanceof ApiError && err.unauthenticated) return;
      setCandidatesState("error");
    }
  }

  async function openEdit() {
    if (incident === null) return;
    setEditTitle(incident.title);
    setEditDescription(incident.description ?? "");
    setEditSeverity(incident.severity);
    setShowEdit(true);
  }

  async function saveEdit() {
    if (incident === null || acting) return;
    const title = editTitle.trim();
    const description = editDescription.trim();
    if (title === "") {
      setActionMessage("Title must not be blank.");
      return;
    }
    if (title.length > 200) {
      setActionMessage("Title must be at most 200 characters.");
      return;
    }
    if (description.length > 2000) {
      setActionMessage("Description must be at most 2000 characters.");
      return;
    }
    // Send only changed fields; the backend treats an empty patch as a no-op.
    const payload: IncidentUpdate = {};
    if (title !== incident.title) payload.title = title;
    if (description !== (incident.description ?? "")) payload.description = description;
    if (editSeverity !== incident.severity) payload.severity = editSeverity;
    if (Object.keys(payload).length === 0) {
      setActionMessage("No changes to save.");
      return;
    }
    setActing(true);
    setActionMessage("");
    try {
      const updated = await api.updateIncident(id, payload);
      setIncident(updated);
      setShowEdit(false);
      setActionMessage("Incident updated.");
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setActing(false);
    }
  }

  async function mutate(kind: "acknowledge" | "resolve" | "attach") {
    if (incident === null || acting) return;
    if (kind === "resolve") {
      const trimmed = notes.trim();
      if (trimmed.length > 2000) {
        setActionMessage("Resolution notes must be at most 2000 characters.");
        return;
      }
    }
    setActing(true);
    setActionMessage("");
    try {
      let updated: IncidentDetailOut;
      if (kind === "acknowledge") {
        updated = await api.acknowledgeIncident(id);
        setActionMessage("Incident acknowledged.");
      } else if (kind === "resolve") {
        const trimmed = notes.trim();
        updated = await api.resolveIncident(id, trimmed === "" ? undefined : trimmed);
        setActionMessage("Incident resolved.");
      } else {
        if (candidateId === "") {
          setActionMessage("Choose an alert to attach.");
          setActing(false);
          return;
        }
        updated = await api.attachAlert(id, candidateId);
        setActionMessage("Alert attached.");
        setShowAttach(false);
        setCandidateId("");
      }
      // Server response is authoritative; never synthesize rows client-side.
      setIncident(updated);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "INVALID_STATE_TRANSITION" || err.code === "ALERT_ALREADY_ATTACHED")
      ) {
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
    <Link href="/incidents" className="link">
      Incidents
    </Link>
  );

  if (state.kind === "not-found")
    return (
      <Empty title="Incident not found">
        It may not exist, or your account may not see its lab. Go back to {back}.
      </Empty>
    );
  if (state.kind === "error")
    return <LoadError what="this incident" message={state.message} onRetry={refresh} />;
  if (incident === null) return <RowsSkeleton />;

  const mayMutate = canMutate(auth.user);
  const active = incident.state === "open" || incident.state === "acknowledged";
  const message = actionMessage !== "" && <Notice>{actionMessage}</Notice>;

  return (
    <>
      <PageHeader
        back={back}
        title={incident.title}
        sub={
          <span className="flex flex-wrap gap-x-5 gap-y-1 text-foreground">
            <Mark kind={incident.state} />
            <Mark kind={incident.severity} />
          </span>
        }
      >
        {mayMutate && incident.state === "open" && (
          <Button type="button" size="sm" disabled={acting} onClick={() => void mutate("acknowledge")}>
            Acknowledge
          </Button>
        )}
        {mayMutate && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={acting}
            onClick={() => {
              setActionMessage("");
              void openEdit();
            }}
          >
            Edit details
          </Button>
        )}
      </PageHeader>

      {!showEdit && !showAttach && message}

      <FormSheet open={showEdit} onOpenChange={setShowEdit} title="Edit incident">
        {message}
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
        >
          <Field id="edit-title" label="Title">
            <Input
              id="edit-title"
              maxLength={200}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </Field>
          <Field id="edit-description" label="Description (optional)">
            <Textarea
              id="edit-description"
              maxLength={2000}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </Field>
          <Field id="edit-severity" label="Severity">
            <Choice
              id="edit-severity"
              value={editSeverity}
              onChange={setEditSeverity}
              options={byLabel(SEVERITY_LABEL)}
            />
          </Field>
          <Button type="submit" size="sm" className="mt-1 justify-self-start" disabled={acting}>
            {acting ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </FormSheet>

      <FormSheet
        open={showAttach}
        onOpenChange={setShowAttach}
        title="Attach an alert"
        description="Alerts from this lab that belong to no incident yet."
      >
        {message}
        {candidatesState === "loading" && <RowsSkeleton rows={1} />}
        {candidatesState === "error" && (
          <LoadError what="alerts" message="" onRetry={() => void openAttach()} />
        )}
        {candidatesState === "idle" &&
          (candidates.length === 0 ? (
            <p className="text-muted-foreground">There are none right now.</p>
          ) : (
            <div className="grid gap-5">
              <div role="radiogroup" aria-label="Alert" className="-mx-3 grid gap-1">
                {candidates.map((a) => (
                  <label
                    key={a.id}
                    className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-secondary has-checked:bg-secondary"
                  >
                    <input
                      type="radio"
                      name="attach-alert"
                      value={a.id}
                      checked={candidateId === a.id}
                      onChange={() => setCandidateId(a.id)}
                      className="mt-0.5 size-[18px] accent-[var(--blue)]"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{ruleName(a)}</span>
                      <span className="block text-muted-foreground">
                        {hostName(a)}, read {reading(a)}, {(STATE_LABEL[a.state] ?? a.state).toLowerCase()},{" "}
                        {formatTime(a.opened_at)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                className="justify-self-start"
                disabled={acting || candidateId === ""}
                onClick={() => void mutate("attach")}
              >
                Attach alert
              </Button>
            </div>
          ))}
      </FormSheet>

      <div className="grid gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {incident.description !== null && (
            <p className="mb-8 max-w-[68ch] text-[15px] wrap-anywhere whitespace-pre-wrap">{incident.description}</p>
          )}
          <Facts
            items={[
              ["Created", formatTime(incident.created_at)],
              [
                "Acknowledged",
                incident.acknowledged_at === null
                  ? "Not yet"
                  : `${formatTime(incident.acknowledged_at)} by ${shortId(incident.acknowledged_by)}`,
              ],
              [
                "Resolved",
                incident.resolved_at === null
                  ? "Not yet"
                  : `${formatTime(incident.resolved_at)} by ${shortId(incident.resolved_by)}`,
              ],
              ...(incident.resolution_notes !== null
                ? [["How it was fixed", incident.resolution_notes] as [string, string]]
                : []),
            ]}
          />

          <div className="mt-12 mb-2 flex min-h-11 flex-wrap items-center justify-between gap-3">
            <h2>
              Attached alerts <span className="font-normal text-muted-foreground">{incident.alerts.length}</span>
            </h2>
            {mayMutate && active && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={acting}
                onClick={() => {
                  setActionMessage("");
                  void openAttach();
                }}
              >
                Attach alert
              </Button>
            )}
          </div>
          {incident.alerts.length === 0 ? (
            <Empty title="No alerts attached yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Alert</TableHead>
                  <TableHead scope="col">State</TableHead>
                  <TableHead scope="col">Computer</TableHead>
                  <TableHead scope="col">Reading</TableHead>
                  <TableHead scope="col">Opened</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incident.alerts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <Link href={`/alerts/${a.id}`} className="row-link">
                        {ruleName(a)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Mark kind={a.state} />
                    </TableCell>
                    <TableCell>
                      <Link href={`/devices/${a.device_id}`} className="row-link font-normal">
                        {hostName(a)}
                      </Link>
                    </TableCell>
                    <TableCell>{reading(a)}</TableCell>
                    <TableCell>{formatTime(a.opened_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {mayMutate && active && (
          <section aria-labelledby="fix-heading" className="self-start rounded-2xl bg-secondary p-6">
            <h2 id="fix-heading" className="mb-4">
              Close this incident
            </h2>
            <Field id="resolution-notes" label="How was it fixed? (optional)">
              <Textarea
                id="resolution-notes"
                className="min-h-28"
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            <ConfirmButton
              title="Close this incident?"
              description="You cannot reopen it."
              confirm="Close incident"
              variant={incident.state === "open" ? "outline" : "default"}
              className="mt-4"
              disabled={acting}
              onConfirm={() => void mutate("resolve")}
            >
              Resolve incident
            </ConfirmButton>
          </section>
        )}
      </div>
    </>
  );
}
