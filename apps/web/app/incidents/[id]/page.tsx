"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../../components/TopBar";
import { SkeletonDetail, SkeletonTable, SkeletonText } from "../../../components/Skeletons";
import {
  ApiError, SEVERITIES, api, type AlertOut, type AlertRuleOut, type IncidentDetailOut, type IncidentUpdate,
  formatTime,
} from "../../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
  formatReading,
  conflictMessage,
  severityBadge,
  shortId,
  stateBadge,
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
      if (!window.confirm("Close this incident? You cannot reopen it.")) return;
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

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );

  if (state.kind === "loading" || (state.kind === "ok" && incident === null)) {
    return (
      <div className="fade-in">
        <p className="crumb">
          <Link href="/incidents">Incidents</Link> / <SkeletonText width="120px" />
        </p>
        <SkeletonText width="320px" height="28px" className="mb" />
        <SkeletonDetail />
        <SkeletonTable columns={4} rows={3} />
      </div>
    );
  }
  if (state.kind === "not-found")
    return (
      <div className="panel">
        <p>Incident not found.</p>
        <p className="muted">
          It may not exist, or your account may not see its lab.{" "}
          <Link href="/incidents">Back to incidents</Link>
        </p>
      </div>
    );
  if (state.kind === "error" || incident === null)
    return (
      <div className="box" role="alert">
        <p>Could not load incident.</p>
        <p className="muted">{state.kind === "error" ? state.message : ""}</p>
        <button type="button" className="ghost" onClick={refresh}>
          Retry
        </button>
      </div>
    );

  const mayMutate = canMutate(auth.user);
  const active = incident.state === "open" || incident.state === "acknowledged";
  const canAck = incident.state === "open";

  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/incidents">Incidents</Link> / {shortId(incident.id)}
      </p>
      <h1>{incident.title}</h1>
      <p>
        <span className={stateBadge(incident.state)}>
          {STATE_LABEL[incident.state] ?? incident.state}
        </span>{" "}
        <span className={severityBadge(incident.severity)}>
          {SEVERITY_LABEL[incident.severity] ?? incident.severity}
        </span>
      </p>

      {actionMessage !== "" && (
        <div className="box" role="status">
          <p>{actionMessage}</p>
        </div>
      )}

      {incident.description !== null && <p className="pre-wrap">{incident.description}</p>}

      <dl className="detail-list">
        <dt>Created</dt>
        <dd>{formatTime(incident.created_at)}</dd>
        <dt>Acknowledged</dt>
        <dd>
          {incident.acknowledged_at === null
            ? "—"
            : `${formatTime(incident.acknowledged_at)} by ${shortId(incident.acknowledged_by)}`}
        </dd>
        <dt>Resolved</dt>
        <dd>
          {incident.resolved_at === null
            ? "—"
            : `${formatTime(incident.resolved_at)} by ${shortId(incident.resolved_by)}`}
        </dd>
        {incident.resolution_notes !== null && (
          <>
            <dt>Resolution notes</dt>
            <dd className="pre-wrap">{incident.resolution_notes}</dd>
          </>
        )}
      </dl>

      {mayMutate && (
        <div className="row-actions">
          {canAck && (
            <button type="button" className="primary" disabled={acting} onClick={() => void mutate("acknowledge")}>
              Acknowledge
            </button>
          )}
          {active && (
            <button type="button" className="ghost" disabled={acting} onClick={() => void openAttach()}>
              Attach alert
            </button>
          )}
          <button type="button" className="ghost" disabled={acting} onClick={() => void openEdit()}>
            Edit details
          </button>
        </div>
      )}

      {showEdit && mayMutate && (
        <div className="panel">
          <div className="field">
            <span>
              <label htmlFor="edit-title">Title</label>
            </span>
            <input
              id="edit-title"
              type="text"
              maxLength={200}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </div>
          <div className="field">
            <span>
              <label htmlFor="edit-description">Description (optional)</label>
            </span>
            <textarea
              id="edit-description"
              rows={3}
              maxLength={2000}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>
          <div className="field">
            <span>
              <label htmlFor="edit-severity">Severity</label>
            </span>
            <select
              id="edit-severity"
              value={editSeverity}
              onChange={(e) => setEditSeverity(e.target.value)}
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABEL[s] ?? s}
                </option>
              ))}
            </select>
          </div>
          <div className="row-actions">
            <button type="button" className="primary" disabled={acting} onClick={() => void saveEdit()}>
              Save changes
            </button>
            <button type="button" className="ghost" onClick={() => setShowEdit(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAttach && mayMutate && active && (
        <div className="panel">
          <div className="field">
            <span>
              <label htmlFor="attach-alert">Alert from this lab</label>
            </span>
            {candidatesState === "loading" && <p className="muted">Loading alerts…</p>}
            {candidatesState === "error" && (
              <p className="muted">Could not load alerts. Close and try again.</p>
            )}
            {candidatesState === "idle" && (
              <select
                id="attach-alert"
                value={candidateId}
                onChange={(e) => setCandidateId(e.target.value)}
              >
                <option value="">Choose an alert…</option>
                {candidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {`${hostName(a)} · ${ruleName(a)} · ${reading(a)} · ${STATE_LABEL[a.state] ?? a.state} · ${formatTime(a.opened_at)}`}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="primary"
              disabled={acting || candidateId === ""}
              onClick={() => void mutate("attach")}
            >
              Attach
            </button>
            <button type="button" className="ghost" onClick={() => setShowAttach(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {mayMutate && active && (
        <div className="panel">
          <div className="field">
            <span>
              <label htmlFor="resolution-notes">How was it fixed? (optional)</label>
            </span>
            <textarea
              id="resolution-notes"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="row-actions">
            <button type="button" className="primary" disabled={acting} onClick={() => void mutate("resolve")}>
              Resolve incident
            </button>
          </div>
        </div>
      )}

      <h2>
        Attached alerts ({incident.alerts.length})
      </h2>
      {incident.alerts.length === 0 ? (
        <div className="panel">
          <p>No alerts attached yet.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th scope="col">State</th>
                <th scope="col">Severity</th>
                <th scope="col">Computer</th>
                <th scope="col">Rule</th>
                <th scope="col">Reading</th>
                <th scope="col">Opened</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {incident.alerts.map((a) => (
                <tr key={a.id}>
                  <td>
                    <span className={stateBadge(a.state)}>
                      {STATE_LABEL[a.state] ?? a.state}
                    </span>
                  </td>
                  <td>
                    <span className={severityBadge(a.severity)}>
                      {SEVERITY_LABEL[a.severity] ?? a.severity}
                    </span>
                  </td>
                  <td className="mono">
                    <Link href={`/devices/${a.device_id}`}>{hostName(a)}</Link>
                  </td>
                  <td>{ruleName(a)}</td>
                  <td className="num">{reading(a)}</td>
                  <td>{formatTime(a.opened_at)}</td>
                  <td>
                    <Link href={`/alerts/${a.id}`}>Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
