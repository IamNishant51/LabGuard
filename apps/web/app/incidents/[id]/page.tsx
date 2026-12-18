"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireAuth } from "../../../components/TopBar";
import { SkeletonDetail, SkeletonTable, SkeletonText } from "../../../components/Skeletons";
import { ApiError, SEVERITIES, api, type AlertOut, type IncidentDetailOut, type IncidentUpdate } from "../../../lib/api";
import {
  SEVERITY_LABEL,
  STATE_LABEL,
  canMutate,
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

function formatTime(value: string | null): string {
  if (value === null) return "—";
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

function alertLabel(a: AlertOut): string {
  const value = a.triggered_value === null ? "no value" : a.triggered_value;
  return `${STATE_LABEL[a.state] ?? a.state} · ${SEVERITY_LABEL[a.severity] ?? a.severity} · ${value} · ${formatTime(a.opened_at)}`;
}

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

  const attachedIds = useMemo(
    () => new Set((incident?.alerts ?? []).map((a) => a.id)),
    [incident]
  );

  async function openAttach() {
    if (incident === null || acting) return;
    setShowAttach(true);
    setCandidatesState("loading");
    try {
      const page = await api.alerts({ lab_id: incident.lab_id, page: 1, page_size: 100 });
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
      if (!window.confirm("Resolve this incident? This is terminal.")) return;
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

  if (state.kind === "loading" || incident === null) {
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
  if (state.kind === "error")
    return (
      <div className="box" role="alert">
        <p>Could not load incident.</p>
        <p className="muted">{state.message}</p>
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
              Mark as Seen (Acknowledge)
            </button>
          )}
          {active && (
            <button type="button" className="ghost" disabled={acting} onClick={() => void openAttach()}>
              Attach Alert
            </button>
          )}
          <button type="button" className="ghost" disabled={acting} onClick={() => void openEdit()}>
            Edit Details
          </button>
        </div>
      )}

      {showEdit && mayMutate && (
        <div className="panel">
          <div className="field">
            <span>
              <label htmlFor="edit-title">Title (1–200 chars)</label>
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
              <label htmlFor="edit-description">Description (optional, ≤2000 chars)</label>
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
            <button type="button" disabled={acting} onClick={() => void saveEdit()}>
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
                    {alertLabel(a)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="row-actions">
            <button
              type="button"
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
              <label htmlFor="resolution-notes">Resolution notes (optional, ≤2000 chars)</label>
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
              Close &amp; Resolve Ticket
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
                <th scope="col">Triggered</th>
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
                  <td className="num">{a.triggered_value === null ? "—" : a.triggered_value}</td>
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
