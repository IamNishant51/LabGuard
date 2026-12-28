"use client";

/**
 * Administration (M9): staff accounts, labs + lab members, and the audit log.
 * Global-admin only; the API enforces the same rule, this page just avoids
 * showing controls that would 403.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AuthPending,
  Choice,
  ConfirmButton,
  Empty,
  Field,
  FormSheet,
  LoadError,
  Mark,
  Notice,
  PageHeader,
  Pager,
  RowsSkeleton,
  SearchInput,
} from "../../components/Kit";
import { useRequireAuth } from "../../lib/auth";
import {
  ApiError,
  api,
  type AuditLogOut,
  type LabOut,
  type MemberOut,
  type UserOut,
  formatTime,
} from "../../lib/api";

const ROLES = ["admin", "staff", "viewer"] as const;
const ROLE_LABEL: Record<string, string> = {
  admin: "Admin (Full control)",
  staff: "Staff (Alerts and incidents)",
  viewer: "Viewer (Read-only)",
};
const SHORT_ROLE: Record<string, string> = { admin: "Admin", staff: "Staff", viewer: "Viewer" };
const ROLE_OPTIONS = ROLES.map((role) => [role, ROLE_LABEL[role]] as const);
const AUDIT_ACTIONS = [
  { value: "", label: "All activity" },
  { value: "device.registered", label: "Computer added" },
  { value: "device.enrollment_issued", label: "Setup key generated" },
  { value: "device.credential_revoked", label: "Setup key revoked" },
  { value: "device.updated", label: "Computer edited" },
  { value: "device.deactivated", label: "Computer disabled" },
  { value: "device.reactivated", label: "Computer enabled" },
  { value: "alert_rule.created", label: "Rule created" },
  { value: "alert_rule.updated", label: "Rule edited" },
  { value: "alert_rule.enabled", label: "Rule enabled" },
  { value: "alert_rule.disabled", label: "Rule disabled" },
  { value: "alert.acknowledged", label: "Alert seen" },
  { value: "alert.resolved", label: "Alert fixed" },
  { value: "incident.created", label: "Ticket created" },
  { value: "incident.updated", label: "Ticket edited" },
  { value: "incident.acknowledged", label: "Ticket seen" },
  { value: "incident.resolved", label: "Ticket resolved" },
  { value: "incident.alert_attached", label: "Alert attached" },
  { value: "lab.created", label: "Lab created" },
  { value: "lab.updated", label: "Lab updated" },
  { value: "lab_member.added", label: "Staff assigned to lab" },
  { value: "lab_member.updated", label: "Lab role changed" },
  { value: "lab_member.removed", label: "Staff removed from lab" },
  { value: "user.created", label: "Account created" },
  { value: "user.updated", label: "Account updated" },
] as const;
const AUDIT_PAGE_SIZE = 25;
const AUDIT_OPTIONS = AUDIT_ACTIONS.map((item) => [item.value, item.label] as const);
const AUDIT_LABEL: Record<string, string> = Object.fromEntries(AUDIT_OPTIONS);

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
  const [showNewUser, setShowNewUser] = useState(false);
  const [showNewLab, setShowNewLab] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [auditReloadKey, setAuditReloadKey] = useState(0);
  const [auditLoaded, setAuditLoaded] = useState(false);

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
      setAuditError("");
      setAuditLoaded(true);
    },
    []
  );

  useEffect(() => {
    if (auth.state !== "ok" || auth.user?.role !== "admin") return;
    const controller = new AbortController();
    Promise.all([loadUsers("", controller.signal), loadLabs(controller.signal)])
      .then(() => {
        setLoaded(true);
        setLoadError("");
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(errorText(err, "Could not load administration data."));
      });
    return () => controller.abort();
  }, [auth.state, auth.user?.role, loadUsers, loadLabs, reloadKey]);

  useEffect(() => {
    if (auth.state !== "ok" || auth.user?.role !== "admin") return;
    const controller = new AbortController();
    loadAudit(auditPage, auditAction, controller.signal).catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAuditError(errorText(err, "Could not load the audit log."));
    });
    return () => controller.abort();
  }, [auth.state, auth.user?.role, auditPage, auditAction, loadAudit, auditReloadKey]);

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

  if (auth.state !== "ok") return <AuthPending auth={auth} />;
  if (auth.user?.role !== "admin")
    return (
      <div>
        <PageHeader title="Administration" sub="Only global administrators can manage accounts and labs." />
        <Link href="/dashboard" className="link">
          Back to overview
        </Link>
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
      setShowNewUser(false);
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
      setShowNewLab(false);
      setLabMessage(`Lab “${created.name}” created.`);
      await loadLabs();
      setMembers([]);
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
    if (selectedLabId === "") return;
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

  function clearUserNotices() {
    setUserMessage("");
    setUserError("");
  }

  function clearLabNotices() {
    setLabMessage("");
    setLabError("");
  }

  function manageLab(labId: string) {
    clearLabNotices();
    setMembers([]);
    setMemberUserId("");
    setSelectedLabId(labId);
  }

  const userNotices = (
    <>
      {userError !== "" && <Notice tone="bad">{userError}</Notice>}
      {userMessage !== "" && <Notice>{userMessage}</Notice>}
    </>
  );
  const labNotices = (
    <>
      {labError !== "" && <Notice tone="bad">{labError}</Notice>}
      {labMessage !== "" && <Notice>{labMessage}</Notice>}
    </>
  );
  const userSheetOpen = showNewUser || editing !== null;
  const labSheetOpen = showNewLab || selectedLab !== null;
  const initialLoad =
    loadError !== "" ? (
      <LoadError
        what="accounts and labs"
        message={loadError}
        onRetry={() => {
          setLoadError("");
          setReloadKey((key) => key + 1);
        }}
      />
    ) : !loaded ? (
      <RowsSkeleton />
    ) : null;

  return (
    <div className="fade-in">
      <PageHeader title="Administration" sub="Staff accounts, computer labs and activity history." />

      <Tabs defaultValue="accounts" className="gap-6">
        <TabsList>
          <TabsTrigger value="accounts">Accounts {loaded && usersTotal}</TabsTrigger>
          <TabsTrigger value="labs">Labs {loaded && labs.length}</TabsTrigger>
          <TabsTrigger value="activity">Activity {auditLoaded && auditTotal}</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts">
          {!userSheetOpen && userNotices}
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setUserError("");
                setUserFilter(userQuery.trim());
                void loadUsers(userQuery.trim()).catch((err) => {
                  setUserError(errorText(err, "Could not load accounts."));
                });
              }}
            >
              <SearchInput
                id="user-q"
                aria-label="Search by email or name"
                placeholder="Search email or name"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
              />
              <Button type="submit" variant="secondary" size="sm">
                Search
              </Button>
              {userFilter !== "" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setUserQuery("");
                    setUserFilter("");
                    setUserError("");
                    void loadUsers().catch((err) => {
                      setUserError(errorText(err, "Could not load accounts."));
                    });
                  }}
                >
                  Clear
                </Button>
              )}
            </form>
            <Button
              size="sm"
              onClick={() => {
                clearUserNotices();
                setShowNewUser(true);
              }}
            >
              New account
            </Button>
          </div>

          {initialLoad ??
            (users.length === 0 ? (
              <Empty title={userFilter !== "" ? "No accounts match." : "No accounts yet."} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Account</TableHead>
                    <TableHead scope="col" className="max-sm:hidden">Role</TableHead>
                    <TableHead scope="col">State</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="font-medium">{user.display_name}</div>
                        <div className="text-muted-foreground">{user.email}</div>
                      </TableCell>
                      <TableCell className="max-sm:hidden">{SHORT_ROLE[user.role] ?? user.role}</TableCell>
                      <TableCell>
                        <Mark kind={user.is_active ? "active" : "deactivated"} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(user)}>
                          Edit
                        </Button>
                        {user.is_active ? (
                          <ConfirmButton
                            variant="ghost"
                            title="Deactivate this account?"
                            description={`${user.email} will no longer be able to sign in.`}
                            confirm="Deactivate"
                            destructive
                            disabled={busy || user.id === auth.user?.id}
                            onConfirm={() => void toggleActive(user)}
                          >
                            Deactivate
                          </ConfirmButton>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || user.id === auth.user?.id}
                            onClick={() => void toggleActive(user)}
                          >
                            Reactivate
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ))}
          {usersTotal > users.length && (
            <p className="mt-4 text-muted-foreground">
              Showing {users.length} of {usersTotal} accounts. Narrow the search to reach the rest.
            </p>
          )}

          <FormSheet
            open={showNewUser}
            onOpenChange={(open) => {
              if (open || busy) return;
              setShowNewUser(false);
              clearUserNotices();
            }}
            title="New account"
          >
            <form className="grid gap-5" onSubmit={(e) => void createUser(e)}>
              {userNotices}
              <Field id="new-email" label="Email">
                <Input
                  id="new-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </Field>
              <Field id="new-name" label="Display name">
                <Input
                  id="new-name"
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </Field>
              <Field id="new-role" label="Global role">
                <Choice id="new-role" value={newRole} onChange={setNewRole} options={ROLE_OPTIONS} />
              </Field>
              <Field id="new-password" label="Password" hint="At least 12 characters.">
                <Input
                  id="new-password"
                  type="password"
                  minLength={12}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" size="sm" className="justify-self-start" disabled={busy}>
                Create account
              </Button>
            </form>
          </FormSheet>

          <FormSheet
            open={editing !== null}
            onOpenChange={(open) => {
              if (open || busy) return;
              setEditingId(null);
              clearUserNotices();
            }}
            title="Edit account"
            description={editing?.email}
          >
            <form className="grid gap-5" onSubmit={(e) => void saveEdit(e)}>
              {userNotices}
              <Field id="edit-name" label="Display name">
                <Input
                  id="edit-name"
                  maxLength={100}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </Field>
              <Field id="edit-role" label="Global role" hint="You cannot demote your own account.">
                <Choice id="edit-role" value={editRole} onChange={setEditRole} options={ROLE_OPTIONS} />
              </Field>
              <Field
                id="edit-password"
                label="New password"
                hint="Optional, at least 12 characters. Setting one signs the account out everywhere."
              >
                <Input
                  id="edit-password"
                  type="password"
                  minLength={12}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" className="justify-self-start" disabled={busy}>
                Save account
              </Button>
            </form>
          </FormSheet>
        </TabsContent>

        <TabsContent value="labs">
          {!labSheetOpen && labNotices}
          <div className="mb-5 flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                clearLabNotices();
                setShowNewLab(true);
              }}
            >
              New lab
            </Button>
          </div>

          {initialLoad ??
            (labs.length === 0 ? (
              <Empty title="No labs yet.">Create one to register computers in it.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Lab</TableHead>
                    <TableHead scope="col">Location</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {labs.map((lab) => (
                    <TableRow key={lab.id}>
                      <TableCell className="font-medium">{lab.name}</TableCell>
                      <TableCell className="text-muted-foreground">{lab.location ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Manage ${lab.name}`}
                          onClick={() => manageLab(lab.id)}
                        >
                          Manage
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ))}

          <FormSheet
            open={showNewLab}
            onOpenChange={(open) => {
              if (open || busy) return;
              setShowNewLab(false);
              clearLabNotices();
            }}
            title="New lab"
          >
            <form className="grid gap-5" onSubmit={(e) => void createLab(e)}>
              {labNotices}
              <Field id="lab-name" label="Lab name">
                <Input
                  id="lab-name"
                  maxLength={100}
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  required
                />
              </Field>
              <Field id="lab-location" label="Location" hint="Optional.">
                <Input
                  id="lab-location"
                  maxLength={200}
                  value={labLocation}
                  onChange={(e) => setLabLocation(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" className="justify-self-start" disabled={busy}>
                Create lab
              </Button>
            </form>
          </FormSheet>

          <FormSheet
            open={selectedLab !== null}
            onOpenChange={(open) => {
              if (open || busy) return;
              setSelectedLabId("");
              clearLabNotices();
            }}
            title={selectedLab?.name ?? "Lab"}
          >
            {labNotices}
            <form className="grid gap-5" onSubmit={(e) => void saveLab(e)}>
              <Field id="lab-rename" label="Name">
                <Input
                  id="lab-rename"
                  maxLength={100}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                />
              </Field>
              <Field id="lab-relocate" label="Location" hint="Leave blank to clear it.">
                <Input
                  id="lab-relocate"
                  maxLength={200}
                  value={locationValue}
                  onChange={(e) => setLocationValue(e.target.value)}
                />
              </Field>
              <Button type="submit" variant="secondary" size="sm" className="justify-self-start" disabled={busy}>
                Save lab
              </Button>
            </form>

            <h2 className="mt-8 mb-3">Members</h2>
            {members.length === 0 ? (
              <p className="text-muted-foreground">No members. Global admins can still manage this lab.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Member</TableHead>
                    <TableHead scope="col">Lab role</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => (
                    <TableRow key={member.user_id}>
                      <TableCell className="whitespace-normal break-all">
                        <div className="font-medium">{member.display_name}</div>
                        <div className="text-muted-foreground">{member.email}</div>
                      </TableCell>
                      <TableCell>{SHORT_ROLE[member.role] ?? member.role}</TableCell>
                      <TableCell className="text-right">
                        <ConfirmButton
                          variant="ghost"
                          title="Remove this member from the lab?"
                          description={member.email}
                          confirm="Remove"
                          destructive
                          disabled={busy}
                          onConfirm={() => void removeMember(member.user_id)}
                        >
                          Remove
                        </ConfirmButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <form className="mt-8 grid gap-5" onSubmit={(e) => void addMember(e)}>
              <Field id="member-user" label="Add or update member">
                <Choice
                  id="member-user"
                  value={memberUserId}
                  onChange={setMemberUserId}
                  placeholder="Choose an account"
                  options={users.map(
                    (user) =>
                      [
                        user.id,
                        `${user.display_name} (${user.email})${user.is_active ? "" : ", deactivated"}`,
                      ] as const
                  )}
                />
              </Field>
              <Field id="member-role" label="Lab role">
                <Choice id="member-role" value={memberRole} onChange={setMemberRole} options={ROLE_OPTIONS} />
              </Field>
              <Button type="submit" size="sm" className="justify-self-start" disabled={busy || memberUserId === ""}>
                Save member
              </Button>
            </form>
          </FormSheet>
        </TabsContent>

        <TabsContent value="activity">
          <div className="mb-5 flex flex-wrap gap-2">
            <Choice
              id="audit-action"
              label="Filter by activity"
              filter
              value={auditAction}
              onChange={(value) => {
                setAuditAction(value);
                setAuditPage(1);
              }}
              options={AUDIT_OPTIONS}
            />
          </div>
          {auditError !== "" ? (
            <LoadError
              what="activity"
              message={auditError}
              onRetry={() => {
                setAuditError("");
                setAuditReloadKey((key) => key + 1);
              }}
            />
          ) : !auditLoaded ? (
            <RowsSkeleton />
          ) : (
            <>
              {auditRows.length === 0 ? (
                <Empty title="No activity matches." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">When</TableHead>
                      <TableHead scope="col" className="max-sm:hidden">Who</TableHead>
                      <TableHead scope="col">What</TableHead>
                      <TableHead scope="col" className="max-sm:hidden">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditRows.map((row) => {
                      const details = [
                        row.entity_type,
                        row.entity_id ? `${row.entity_id.slice(0, 8)}…` : "",
                        row.metadata ? JSON.stringify(row.metadata) : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <TableRow key={row.id}>
                          <TableCell>{formatTime(row.created_at)}</TableCell>
                          <TableCell className="max-sm:hidden">{row.actor_email ?? "system"}</TableCell>
                          <TableCell>{AUDIT_LABEL[row.action] ?? row.action}</TableCell>
                          <TableCell
                            className="max-w-72 truncate font-mono text-[13px] text-muted-foreground max-sm:hidden"
                            title={details}
                          >
                            {details}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              {auditTotal > 0 && (
                <Pager
                  page={auditPage}
                  pageSize={AUDIT_PAGE_SIZE}
                  total={auditTotal}
                  noun="event"
                  onPage={setAuditPage}
                />
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
