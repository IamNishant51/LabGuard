"use client";

/**
 * Administration (M9): staff accounts, labs + lab members, and the audit log.
 * Global-admin only; the API enforces the same rule, this page just avoids
 * showing controls that would 403.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import {
  ApiError,
  api,
  type AuditLogOut,
  type LabOut,
  type MemberOut,
  type UserOut,
} from "../../lib/api";

const ROLES = ["admin", "staff", "viewer"] as const;
const ROLE_LABEL: Record<string, string> = {
  admin: "Admin (Full control)",
  staff: "Staff (Manage labs & PCs)",
  viewer: "Viewer (Read-only)",
};
const AUDIT_ACTIONS = [
  { value: "", label: "All activity" },
  { value: "device.registered", label: "Computer added (device.registered)" },
  { value: "device.enrollment_issued", label: "Setup key generated (device.enrollment_issued)" },
  { value: "device.credential_revoked", label: "Setup key revoked (device.credential_revoked)" },
  { value: "device.updated", label: "Computer edited (device.updated)" },
  { value: "device.deactivated", label: "Computer disabled (device.deactivated)" },
  { value: "device.reactivated", label: "Computer enabled (device.reactivated)" },
  { value: "alert_rule.created", label: "Rule created (alert_rule.created)" },
  { value: "alert_rule.updated", label: "Rule edited (alert_rule.updated)" },
  { value: "alert_rule.enabled", label: "Rule enabled (alert_rule.enabled)" },
  { value: "alert_rule.disabled", label: "Rule disabled (alert_rule.disabled)" },
  { value: "alert.acknowledged", label: "Alert seen (alert.acknowledged)" },
  { value: "alert.resolved", label: "Alert fixed (alert.resolved)" },
  { value: "incident.created", label: "Ticket created (incident.created)" },
  { value: "incident.updated", label: "Ticket edited (incident.updated)" },
  { value: "incident.acknowledged", label: "Ticket seen (incident.acknowledged)" },
  { value: "incident.resolved", label: "Ticket resolved (incident.resolved)" },
  { value: "incident.alert_attached", label: "Alert attached (incident.alert_attached)" },
  { value: "lab.created", label: "Lab created (lab.created)" },
  { value: "lab.updated", label: "Lab updated (lab.updated)" },
  { value: "lab_member.added", label: "Staff assigned to lab (lab_member.added)" },
  { value: "lab_member.updated", label: "Lab role changed (lab_member.updated)" },
  { value: "lab_member.removed", label: "Staff removed from lab (lab_member.removed)" },
  { value: "user.created", label: "Account created (user.created)" },
  { value: "user.updated", label: "Account updated (user.updated)" },
] as const;
const AUDIT_PAGE_SIZE = 25;

function formatTime(value: string): string {
  const ms = Date.parse(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString();
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

export default function AdminPage() {
  const auth = useRequireAuth();

  // Accounts
  const [users, setUsers] = useState<UserOut[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [userQuery, setUserQuery] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<string>("staff");
  const [newPassword, setNewPassword] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<string>("staff");
  const [editPassword, setEditPassword] = useState("");
  const [userMessage, setUserMessage] = useState("");
  const [userError, setUserError] = useState("");
  const [busy, setBusy] = useState(false);

  // Labs and members
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [labName, setLabName] = useState("");
  const [labLocation, setLabLocation] = useState("");
  const [selectedLabId, setSelectedLabId] = useState<string>("");
  const [renameValue, setRenameValue] = useState("");
  const [locationValue, setLocationValue] = useState("");
  const [members, setMembers] = useState<MemberOut[]>([]);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState<string>("viewer");
  const [labMessage, setLabMessage] = useState("");
  const [labError, setLabError] = useState("");

  // Audit
  const [auditRows, setAuditRows] = useState<AuditLogOut[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditAction, setAuditAction] = useState("");
  const [auditError, setAuditError] = useState("");

  const loadUsers = useCallback(async (q = "", signal?: AbortSignal) => {
    const page = await api.users({ page_size: 100, q: q || undefined }, signal);
    setUsers(page.items);
    setUsersTotal(page.total);
  }, []);

  const loadLabs = useCallback(async (signal?: AbortSignal) => {
    const page = await api.labs(100, signal);
    setLabs(page.items);
  }, []);

  const loadAudit = useCallback(
    async (page: number, action: string, signal?: AbortSignal) => {
      const result = await api.auditLogs(
        { page, page_size: AUDIT_PAGE_SIZE, action: action || undefined },
        signal
      );
      setAuditRows(result.items);
      setAuditTotal(result.total);
      setAuditPage(result.page);
    },
    []
  );

  useEffect(() => {
    if (auth.state !== "ok" || auth.user?.role !== "admin") return;
    const controller = new AbortController();
    Promise.all([loadUsers("", controller.signal), loadLabs(controller.signal)]).catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setUserError(errorText(err, "Could not load administration data."));
    });
    return () => controller.abort();
  }, [auth.state, auth.user?.role, loadUsers, loadLabs]);

  useEffect(() => {
    if (auth.state !== "ok" || auth.user?.role !== "admin") return;
    const controller = new AbortController();
    loadAudit(auditPage, auditAction, controller.signal).catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAuditError(errorText(err, "Could not load the audit log."));
    });
    return () => controller.abort();
  }, [auth.state, auth.user?.role, auditPage, auditAction, loadAudit]);

  const loadMembers = useCallback(async (labId: string, signal?: AbortSignal) => {
    setMembers(await api.labMembers(labId, signal));
  }, []);

  useEffect(() => {
    const lab = labs.find((item) => item.id === selectedLabId);
    if (!lab) return;
    setRenameValue(lab.name);
    setLocationValue(lab.location ?? "");
    const controller = new AbortController();
    loadMembers(lab.id, controller.signal).catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setLabError(errorText(err, "Could not load lab members."));
    });
    return () => controller.abort();
  }, [selectedLabId, labs, loadMembers]);

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );
  if (auth.user === null) return <p>Checking sign-in…</p>;
  if (auth.user.role !== "admin")
    return (
      <div className="panel">
        <h1>Administration</h1>
        <p>Only global administrators can manage accounts and labs.</p>
        <p className="muted">
          <Link href="/dashboard">Back to overview</Link>
        </p>
      </div>
    );

  async function createUser(event: React.FormEvent) {
    event.preventDefault();
    setUserMessage("");
    setUserError("");
    setBusy(true);
    try {
      await api.createUser({
        email: newEmail,
        password: newPassword,
        display_name: newName,
        role: newRole,
      });
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      setUserMessage("Account created.");
      await loadUsers();
    } catch (err) {
      setUserError(errorText(err, "Could not create the account."));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(user: UserOut) {
    setEditingId(user.id);
    setEditName(user.display_name);
    setEditRole(user.role);
    setEditPassword("");
    setUserMessage("");
    setUserError("");
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (editingId === null) return;
    setUserMessage("");
    setUserError("");
    setBusy(true);
    try {
      await api.updateUser(editingId, {
        display_name: editName,
        role: editRole,
        ...(editPassword === "" ? {} : { password: editPassword }),
      });
      setEditingId(null);
      setEditPassword("");
      setUserMessage("Account updated.");
      await loadUsers();
    } catch (err) {
      setUserError(errorText(err, "Could not update the account."));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(user: UserOut) {
    setUserMessage("");
    setUserError("");
    setBusy(true);
    try {
      await api.updateUser(user.id, { is_active: !user.is_active });
      setUserMessage(user.is_active ? "Account deactivated." : "Account reactivated.");
      await loadUsers();
    } catch (err) {
      setUserError(errorText(err, "Could not change the account state."));
    } finally {
      setBusy(false);
    }
  }

  async function createLab(event: React.FormEvent) {
    event.preventDefault();
    setLabMessage("");
    setLabError("");
    setBusy(true);
    try {
      const created = await api.createLab({
        name: labName,
        location: labLocation.trim() === "" ? null : labLocation,
      });
      setLabName("");
      setLabLocation("");
      setLabMessage(`Lab “${created.name}” created.`);
      await loadLabs();
      setSelectedLabId(created.id);
    } catch (err) {
      setLabError(errorText(err, "Could not create the lab."));
    } finally {
      setBusy(false);
    }
  }

  async function saveLab(event: React.FormEvent) {
    event.preventDefault();
    if (selectedLabId === "") return;
    setLabMessage("");
    setLabError("");
    setBusy(true);
    try {
      await api.updateLab(selectedLabId, {
        name: renameValue,
        location: locationValue.trim() === "" ? null : locationValue,
      });
      setLabMessage("Lab updated.");
      await loadLabs();
    } catch (err) {
      setLabError(errorText(err, "Could not update the lab."));
    } finally {
      setBusy(false);
    }
  }

  async function addMember(event: React.FormEvent) {
    event.preventDefault();
    if (selectedLabId === "" || memberUserId === "") return;
    setLabMessage("");
    setLabError("");
    setBusy(true);
    try {
      await api.addLabMember(selectedLabId, memberUserId, memberRole);
      setMemberUserId("");
      setLabMessage("Member saved.");
      await loadMembers(selectedLabId);
    } catch (err) {
      setLabError(errorText(err, "Could not save the member."));
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId: string) {
    if (selectedLabId === "" || !window.confirm("Remove this member from the lab?")) return;
    setLabMessage("");
    setLabError("");
    setBusy(true);
    try {
      await api.removeLabMember(selectedLabId, userId);
      setLabMessage("Member removed.");
      await loadMembers(selectedLabId);
    } catch (err) {
      setLabError(errorText(err, "Could not remove the member."));
    } finally {
      setBusy(false);
    }
  }

  const selectedLab = labs.find((item) => item.id === selectedLabId) ?? null;
  const editing = users.find((item) => item.id === editingId) ?? null;

  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/dashboard">Overview</Link> / Admin &amp; Lab Setup
      </p>
      <h1>Admin &amp; Lab Setup</h1>
      <p className="page-sub">
        Add staff logins, create computer labs, assign who can manage each lab, and review activity history.
      </p>

      {userError !== "" && (
        <div className="box" role="alert">
          <p>{userError}</p>
        </div>
      )}

      <h2>Staff Accounts ({usersTotal})</h2>
      <form className="filters" onSubmit={(e) => void createUser(e)}>
        <div className="field">
          <label htmlFor="new-email">Email</label>
          <input
            id="new-email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="new-name">Display name</label>
          <input
            id="new-name"
            type="text"
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="new-role">Global role</label>
          <select id="new-role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABEL[role]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="new-password">Password (min 12)</label>
          <input
            id="new-password"
            type="password"
            minLength={12}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          Create account
        </button>
      </form>
      {userMessage !== "" && (
        <div className="box" role="status">
          <p>{userMessage}</p>
        </div>
      )}

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setUserFilter(userQuery.trim());
          void loadUsers(userQuery.trim()).catch((err) => {
            setUserError(errorText(err, "Could not load accounts."));
          });
        }}
      >
        <div className="field">
          <label htmlFor="user-q">Search email or name</label>
          <input
            id="user-q"
            type="text"
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
          />
        </div>
        <button type="submit" className="ghost">
          Filter
        </button>
        {userFilter !== "" && (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setUserQuery("");
              setUserFilter("");
              void loadUsers().catch((err) => {
                setUserError(errorText(err, "Could not load accounts."));
              });
            }}
          >
            Clear
          </button>
        )}
      </form>

      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">State</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className={user.is_active ? "spine-ok" : "spine-neutral"}>
                <td>{user.email}</td>
                <td>{user.display_name}</td>
                <td>{ROLE_LABEL[user.role] ?? user.role}</td>
                <td>{user.is_active ? "Active" : "Deactivated"}</td>
                <td>
                  <button type="button" className="ghost" onClick={() => startEdit(user)}>
                    Edit
                  </button>{" "}
                  <button
                    type="button"
                    className="ghost"
                    disabled={busy || user.id === auth.user?.id}
                    onClick={() => void toggleActive(user)}
                  >
                    {user.is_active ? "Deactivate" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={5}>No accounts yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {usersTotal > users.length && (
        <p className="muted">
          Showing {users.length} of {usersTotal} accounts; narrow the search to
          reach the rest.
        </p>
      )}

      {editing !== null && (
        <form className="panel" onSubmit={(e) => void saveEdit(e)}>
          <h2 className="mt0">Edit {editing.email}</h2>
          <div className="filters">
            <div className="field">
              <label htmlFor="edit-name">Display name</label>
              <input
                id="edit-name"
                type="text"
                maxLength={100}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-role">Global role</label>
              <select
                id="edit-role"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value)}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="edit-password">New password (optional, min 12)</label>
              <input
                id="edit-password"
                type="password"
                minLength={12}
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
              />
            </div>
          </div>
          <p className="muted">
            Setting a password signs that account out everywhere. You cannot
            deactivate or demote your own account.
          </p>
          <div className="row-actions">
            <button type="submit" className="primary" disabled={busy}>
              Save account
            </button>
            <button type="button" className="ghost" onClick={() => setEditingId(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <h2>Computer Labs ({labs.length})</h2>
      <form className="filters" onSubmit={(e) => void createLab(e)}>
        <div className="field">
          <label htmlFor="lab-name">Lab name</label>
          <input
            id="lab-name"
            type="text"
            maxLength={100}
            value={labName}
            onChange={(e) => setLabName(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="lab-location">Location (optional)</label>
          <input
            id="lab-location"
            type="text"
            maxLength={200}
            value={labLocation}
            onChange={(e) => setLabLocation(e.target.value)}
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          Create lab
        </button>
      </form>

      {labError !== "" && (
        <div className="box" role="alert">
          <p>{labError}</p>
        </div>
      )}
      {labMessage !== "" && (
        <div className="box" role="status">
          <p>{labMessage}</p>
        </div>
      )}

      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">Lab</th>
              <th scope="col">Location</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {labs.map((lab) => (
              <tr key={lab.id} className={lab.id === selectedLabId ? "spine-info" : "spine-ok"}>
                <td>{lab.name}</td>
                <td>{lab.location ?? "—"}</td>
                <td>
                  <button
                    type="button"
                    className="ghost"
                    aria-pressed={lab.id === selectedLabId}
                    onClick={() => setSelectedLabId(lab.id)}
                  >
                    {lab.id === selectedLabId ? "Managing" : "Manage members"}
                  </button>
                </td>
              </tr>
            ))}
            {labs.length === 0 && (
              <tr>
                <td colSpan={3}>No labs yet. Create one to register devices in it.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedLab !== null && (
        <div className="panel">
          <h2 className="mt0">{selectedLab.name} — members</h2>
          <form className="filters" onSubmit={(e) => void saveLab(e)}>
            <div className="field">
              <label htmlFor="lab-rename">Name</label>
              <input
                id="lab-rename"
                type="text"
                maxLength={100}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="lab-relocate">Location (blank clears)</label>
              <input
                id="lab-relocate"
                type="text"
                maxLength={200}
                value={locationValue}
                onChange={(e) => setLocationValue(e.target.value)}
              />
            </div>
            <button type="submit" className="ghost" disabled={busy}>
              Save lab
            </button>
          </form>

          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Email</th>
                  <th scope="col">Lab role</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.user_id} className="spine-neutral">
                    <td>{member.display_name}</td>
                    <td>{member.email}</td>
                    <td>{ROLE_LABEL[member.role] ?? member.role}</td>
                    <td>
                      <button
                        type="button"
                        className="ghost"
                        disabled={busy}
                        onClick={() => void removeMember(member.user_id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
                {members.length === 0 && (
                  <tr>
                    <td colSpan={4}>No members. Global admins can still manage this lab.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <form className="filters" onSubmit={(e) => void addMember(e)}>
            <div className="field">
              <label htmlFor="member-user">Add or update member</label>
              <select
                id="member-user"
                value={memberUserId}
                onChange={(e) => setMemberUserId(e.target.value)}
                required
              >
                <option value="">Choose an account…</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.display_name} ({user.email})
                    {user.is_active ? "" : " — deactivated"}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="member-role">Lab role</label>
              <select
                id="member-role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="primary" disabled={busy || memberUserId === ""}>
              Save member
            </button>
          </form>
        </div>
      )}

      <h2>Activity History ({auditTotal})</h2>
      {auditError !== "" && (
        <div className="box" role="alert">
          <p>{auditError}</p>
        </div>
      )}
      <div className="filters">
        <div className="field">
          <label htmlFor="audit-action">Filter by activity</label>
          <select
            id="audit-action"
            value={auditAction}
            onChange={(e) => {
              setAuditAction(e.target.value);
              setAuditPage(1);
            }}
          >
            {AUDIT_ACTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Actor</th>
              <th scope="col">Action</th>
              <th scope="col">Entity</th>
              <th scope="col">Metadata</th>
            </tr>
          </thead>
          <tbody>
            {auditRows.map((row) => (
              <tr key={row.id} className="spine-neutral">
                <td className="num">{formatTime(row.created_at)}</td>
                <td>{row.actor_email ?? "system"}</td>
                <td className="mono">{row.action}</td>
                <td className="mono">
                  {row.entity_type}
                  {row.entity_id ? ` ${row.entity_id.slice(0, 8)}…` : ""}
                </td>
                <td className="mono">{row.metadata ? JSON.stringify(row.metadata) : "—"}</td>
              </tr>
            ))}
            {auditRows.length === 0 && (
              <tr>
                <td colSpan={5}>No audit rows match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button
          type="button"
          className="ghost"
          disabled={auditPage <= 1}
          onClick={() => setAuditPage((page) => Math.max(1, page - 1))}
        >
          Previous
        </button>
        <span>
          Page {auditPage} of {Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_SIZE))} ·{" "}
          {auditTotal} rows
        </span>
        <button
          type="button"
          className="ghost"
          disabled={auditPage * AUDIT_PAGE_SIZE >= auditTotal}
          onClick={() => setAuditPage((page) => page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
