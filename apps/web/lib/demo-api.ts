/** Stand-in for the LabGuard API on the hosted demo (NEXT_PUBLIC_STATIC_DEMO=1).
 *
 * All data here is made up. It lives in this browser tab (sessionStorage), so
 * nothing a visitor types is sent anywhere and each visitor has their own copy.
 * Rules mirror `services/api`; the real API stays the authority.
 * ponytail: new alert rules do not fire by themselves, only "check for offline
 * PCs" opens alerts. Run the real API to see rules evaluated on readings.
 */
import type {
  AlertOut,
  AlertRuleOut,
  AuditLogOut,
  DeviceOut,
  IncidentOut,
  LabOut,
  MetricOut,
  UserOut,
} from "./api";
import { deviceStatus } from "./status";

export const DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === "1";
/** Not a real server. `.example` never resolves, so copied commands go nowhere. */
export const DEMO_API_BASE = "https://labguard.example";
export const DEMO_ACCOUNTS = [
  { role: "Admin", email: "admin@college.example", password: "demo" },
  { role: "Staff", email: "instructor@college.example", password: "demo" },
];

/** `beat`: seconds since the last check-in while the PC keeps reporting; null once it stopped. */
type Device = DeviceOut & { beat: number | null; keys: number; load: number };
type Incident = Omit<IncidentOut, "alert_count"> & { alert_ids: string[] };
type Member = { lab_id: string; user_id: string; role: string };
type Db = {
  me: string | null;
  users: UserOut[];
  labs: LabOut[];
  members: Member[];
  devices: Device[];
  rules: AlertRuleOut[];
  alerts: AlertOut[];
  incidents: Incident[];
  audit: AuditLogOut[];
};
type Query = Record<string, string | number | boolean | undefined | null>;
type Body = Record<string, unknown>;

const KEY = "labguard-demo";
const MIN = 60;
const DAY = 86_400;
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const uid = () =>
  // randomUUID needs HTTPS or localhost; the fallback covers a plain-HTTP preview.
  crypto.randomUUID?.() ?? `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

class Fail {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly message: string
  ) {}
}
const missing = (what: string) =>
  new Fail(404, `${what.toUpperCase().replace(" ", "_")}_NOT_FOUND`, `The requested ${what} was not found.`);

function seed(): Db {
  const user = (id: string, email: string, display_name: string, role: string, is_active = true) => ({
    id, email, display_name, role, is_active,
  });
  const users = [
    user("a1f0c3d2-demo-user", "admin@college.example", "Dr. Alan Vance (Admin)", "admin"),
    user("b7e4d915-demo-user", "instructor@college.example", "Prof. Sarah Connor (Staff)", "staff"),
    user("c52b8e60-demo-user", "viewer@college.example", "Lab Office (Viewer)", "viewer"),
  ];
  const [admin, staff, viewer] = users;
  const lab = (id: string, name: string, location: string): LabOut => ({
    id, name, location, is_active: true, created_at: ago(30 * DAY),
  });
  const ada = lab("lab-ada-301", "Ada Lovelace Lab 301", "Engineering Hall, Room 301");
  const turing = lab("lab-turing-102", "Turing Computing Center", "Science Quad, Lab 102");

  // [seconds since check-in (null = never), still reporting, usual CPU %]
  const pc = (l: LabOut, n: number, row: string, os: string, seen: number | null, live: boolean, load: number): Device => {
    const host = `${l === ada ? "ada" : "turing"}-pc-${String(n).padStart(2, "0")}`;
    return {
      id: `pc-${host}`,
      lab_id: l.id,
      hostname: host,
      display_name: `${l === ada ? "Workstation" : "Linux Terminal"} ${String(n).padStart(2, "0")} (${row})`,
      platform: seen === null ? null : os,
      agent_version: seen === null ? null : "0.1.0",
      is_active: true,
      last_seen_at: seen === null ? null : ago(seen),
      created_at: ago(20 * DAY),
      updated_at: ago(seen ?? 20 * DAY),
      beat: live ? seen : null,
      keys: seen === null ? 0 : 1,
      load,
    };
  };
  const win = "Windows 11 Enterprise x64";
  const devices = [
    pc(ada, 1, "Row A", win, 15, true, 34),
    pc(ada, 2, "Row A", win, 20, true, 86),
    pc(ada, 3, "Row A", "Windows 10 Pro x64", 240, true, 28),
    pc(ada, 4, "Row A", win, 45 * MIN, false, 40),
    pc(ada, 5, "Row B", win, 9, true, 22),
    pc(ada, 6, "Row B", win, 27, true, 47),
    pc(ada, 7, "Row B", win, 12, true, 31),
    pc(ada, 8, "Row B", win, 18, true, 55),
    pc(turing, 1, "Row A", "Ubuntu 22.04.4 LTS x64", 12, true, 18),
    pc(turing, 2, "Row A", "Ubuntu 24.04 LTS x64", 25, true, 36),
    pc(turing, 3, "Row A", "Ubuntu 24.04 LTS x64", 7, true, 26),
    pc(turing, 4, "Row B", "Ubuntu 22.04.4 LTS x64", 22, true, 49),
    pc(turing, 5, "Row B", "Ubuntu 24.04 LTS x64", 5 * 3600, false, 30),
    pc(turing, 6, "Row B", "", null, false, 0),
  ];

  const rule = (id: string, l: LabOut, name: string, metric: string, threshold: number, samples: number, severity: string): AlertRuleOut => ({
    id, lab_id: l.id, device_id: null, name, metric, operator: "gt", threshold,
    consecutive_samples: samples, severity, is_enabled: true, created_at: ago(18 * DAY), updated_at: ago(18 * DAY),
  });
  const rules = [
    rule("rule-ada-cpu", ada, "High CPU (over 80%)", "cpu", 80, 2, "warning"),
    rule("rule-ada-memory", ada, "Memory almost full (over 90%)", "memory", 90, 3, "critical"),
    rule("rule-ada-offline", ada, "PC offline (over 2 min)", "presence", 120, 1, "warning"),
    rule("rule-turing-disk", turing, "Disk almost full (over 90%)", "disk", 90, 1, "critical"),
    rule("rule-turing-offline", turing, "PC offline (over 10 min)", "presence", 600, 1, "critical"),
  ];

  const alert = (
    id: string, r: AlertRuleOut, host: string, value: number, opened: number, seen: number | null = null, fixed: number | null = null
  ): AlertOut => ({
    id, rule_id: r.id, lab_id: r.lab_id, device_id: `pc-${host}`, triggered_value: value, threshold: r.threshold,
    severity: r.severity, state: fixed !== null ? "resolved" : seen !== null ? "acknowledged" : "open",
    opened_at: ago(opened),
    acknowledged_at: seen === null ? null : ago(seen), acknowledged_by: seen === null ? null : staff.id,
    resolved_at: fixed === null ? null : ago(fixed), resolved_by: fixed === null ? null : staff.id,
    updated_at: ago(fixed ?? seen ?? opened),
  });
  const alerts = [
    alert("alert-0001", rules[0], "ada-pc-02", 88.5, 15 * MIN),
    alert("alert-0002", rules[2], "ada-pc-03", 125, 2 * MIN, 1 * MIN),
    alert("alert-0003", rules[2], "ada-pc-04", 130, 43 * MIN),
    alert("alert-0004", rules[4], "turing-pc-05", 640, 5 * 3600 - 10 * MIN, 4 * 3600),
    alert("alert-0005", rules[3], "turing-pc-04", 93.2, 2 * DAY, 2 * DAY - 20 * MIN, 2 * DAY - 90 * MIN),
    alert("alert-0006", rules[1], "ada-pc-08", 94.1, 4 * DAY, 4 * DAY - 10 * MIN, 4 * DAY - 40 * MIN),
  ];

  const incidents: Incident[] = [
    {
      id: "incident-0001", lab_id: ada.id, title: "Workstation 02 is running hot in Lab 301",
      description: "Compiler jobs from the afternoon class. CPU has stayed over 80%.", severity: "warning", state: "open",
      acknowledged_at: null, acknowledged_by: null, resolved_at: null, resolved_by: null, resolution_notes: null,
      created_at: ago(12 * MIN), updated_at: ago(12 * MIN), alert_ids: ["alert-0001"],
    },
    {
      id: "incident-0002", lab_id: turing.id, title: "Linux Terminal 05 does not start",
      description: "No power light. Checking the cable and the wall socket.", severity: "critical", state: "acknowledged",
      acknowledged_at: ago(4 * 3600), acknowledged_by: staff.id, resolved_at: null, resolved_by: null, resolution_notes: null,
      created_at: ago(4.5 * 3600), updated_at: ago(4 * 3600), alert_ids: ["alert-0004"],
    },
    {
      id: "incident-0003", lab_id: turing.id, title: "Disk full on Linux Terminal 04",
      description: "Old build files filled the disk.", severity: "critical", state: "resolved",
      acknowledged_at: ago(2 * DAY - 20 * MIN), acknowledged_by: staff.id,
      resolved_at: ago(2 * DAY - 90 * MIN), resolved_by: staff.id, resolution_notes: "Removed old build files. 60 GB free again.",
      created_at: ago(2 * DAY - 10 * MIN), updated_at: ago(2 * DAY - 90 * MIN), alert_ids: ["alert-0005"],
    },
  ];

  const log = (n: number, who: UserOut, action: string, type: string, entity: string, metadata: Body, seconds: number): AuditLogOut => ({
    id: n, actor_user_id: who.id, actor_email: who.email, actor_display_name: who.display_name,
    action, entity_type: type, entity_id: entity, metadata, created_at: ago(seconds),
  });
  return {
    me: null,
    users,
    labs: [ada, turing],
    members: [
      { lab_id: ada.id, user_id: staff.id, role: "staff" },
      { lab_id: turing.id, user_id: staff.id, role: "admin" },
      { lab_id: ada.id, user_id: viewer.id, role: "viewer" },
    ],
    devices,
    rules,
    alerts,
    incidents,
    audit: [
      log(7, staff, "incident.created", "incident", "incident-0001", { title: incidents[0].title }, 12 * MIN),
      log(6, staff, "incident.acknowledged", "incident", "incident-0002", { state: "acknowledged" }, 4 * 3600),
      log(5, staff, "incident.resolved", "incident", "incident-0003", { state: "resolved" }, 2 * DAY - 90 * MIN),
      log(4, admin, "alert_rule.created", "alert_rule", rules[0].id, { name: rules[0].name }, 18 * DAY),
      log(3, admin, "device.registered", "device", "pc-ada-pc-01", { hostname: "ada-pc-01" }, 20 * DAY),
      log(2, admin, "user.created", "user", staff.id, { email: staff.email, role: "staff" }, 29 * DAY),
      log(1, admin, "lab.created", "lab", ada.id, { name: ada.name }, 30 * DAY),
    ],
  };
}

let memory: Db | null = null;

function load(): Db {
  if (memory === null) {
    try {
      memory = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Db | null;
    } catch {
      memory = null; // blocked or damaged storage: start from the seed
    }
    memory ??= seed();
  }
  for (const d of memory.devices) if (d.beat !== null) d.last_seen_at = d.updated_at = ago(d.beat);
  return memory;
}

function save(db: Db): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    // Storage blocked: the demo still works until the page is reloaded.
  }
}

const GB = 1e9;
/** Made-up but repeatable readings: the same PC and time always give the same numbers. */
function readings(d: Device, startMs: number, endMs: number): MetricOut[] {
  const seen = d.last_seen_at === null ? null : Date.parse(d.last_seen_at);
  if (seen === null) return [];
  const span = endMs - startMs;
  const step = (span <= 6 * 3_600_000 ? 1 : span <= DAY * 1000 ? 5 : 30) * 60_000;
  const phase = [...d.id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const clamp = (v: number) => Math.round(Math.min(99, Math.max(2, v)) * 10) / 10;
  const linux = d.platform?.startsWith("Ubuntu") ?? false;
  const diskTotal = (linux ? 256 : 512) * GB;
  const out: MetricOut[] = [];
  const first = Math.max(startMs, Date.parse(d.created_at));
  for (let t = Math.min(seen, endMs - 1); t >= first && out.length < 500; t -= step) {
    const m = t / 60_000;
    const wave = Math.sin(m / 47 + phase) * 6 + Math.sin(m / 13 + phase * 2) * 4 + Math.sin(m * 2.3 + phase) * 2;
    // The busy PC only became busy about 20 minutes before now.
    const usual = d.load > 80 && Date.now() - t > 20 * 60_000 ? 52 : d.load;
    const cpu = clamp(usual + (d.load > 80 && usual > 80 ? wave / 4 : wave));
    const memoryPercent = clamp(38 + d.load / 3 + Math.sin(m / 90 + phase) * 4);
    const volume = (label: string, percent: number, total: number) => ({
      label, disk_percent: percent, used_bytes: Math.round((total * percent) / 100), total_bytes: total,
    });
    const main = volume(linux ? "/" : "C:\\", 35 + (phase % 30), diskTotal);
    out.push({
      id: Math.floor(t / 1000),
      recorded_at: new Date(t).toISOString(),
      agent_timestamp: null,
      cpu_percent: cpu,
      memory_percent: memoryPercent,
      memory_used_bytes: Math.round(16 * GB * (memoryPercent / 100)),
      memory_total_bytes: 16 * GB,
      disk_percent: main.disk_percent,
      disk_used_bytes: main.used_bytes,
      disk_total_bytes: main.total_bytes,
      volumes: d.load > 80 ? [main, volume("D:\\", 28.1, 1000 * GB)] : [main],
    });
  }
  return out;
}

function page<T>(rows: T[], query: Query) {
  const size = Number(query.page_size ?? 25);
  const current = Math.min(Number(query.page ?? 1), Math.max(Math.ceil(rows.length / size), 1));
  return { items: rows.slice((current - 1) * size, current * size), page: current, page_size: size, total: rows.length };
}

const given = (v: unknown) => v !== undefined && v !== null && v !== "";
/** Keep rows whose fields equal the filters that were set. */
const where = <T extends object>(rows: T[], query: Query, ...fields: (keyof T & string)[]) =>
  rows.filter((row) => fields.every((f) => !given(query[f]) || row[f] === query[f]));
const newest = <T extends { id: string | number }>(rows: T[], by: keyof T) =>
  [...rows].sort((a, b) => String(b[by]).localeCompare(String(a[by])));
const text = (v: unknown) => String(v ?? "").trim();
const has = (hay: string | null, needle: unknown) => (hay ?? "").toLowerCase().includes(text(needle).toLowerCase());

function handle(db: Db, method: string, path: string, query: Query, body: Body): unknown {
  const [area, id, action, extra] = path.replace("/api/v1/", "").split("/").map(decodeURIComponent);
  const route = `${method} ${area}${id ? "/:id" : ""}${action ? `/${action}` : ""}`;

  if (area === "health") return { status: "ok (demo)", server_time: ago(0), version: "demo" };
  if (area === "auth" && id === "login") {
    // Any password works, and it is not kept: nobody should type a real one here.
    const user = db.users.find((u) => u.email === text(body.email).toLowerCase() && u.is_active);
    if (!user) throw new Fail(401, "UNAUTHENTICATED", "This is a demo. Use the Admin demo or Staff demo button.");
    db.me = user.id;
    return user;
  }
  if (area === "auth" && id === "logout") {
    db.me = null;
    return undefined;
  }
  const me = db.users.find((u) => u.id === db.me && u.is_active);
  if (!me) throw new Fail(401, "UNAUTHENTICATED", "Authentication is required.");
  if (area === "auth") return me;

  const isAdmin = me.role === "admin";
  const roleIn = (labId: string) =>
    isAdmin ? "admin" : db.members.find((m) => m.lab_id === labId && m.user_id === me.id)?.role;
  const visible = <T extends { lab_id: string }>(rows: T[]) => rows.filter((r) => roleIn(r.lab_id) !== undefined);
  const find = <T extends { id: string; lab_id: string }>(rows: T[], wanted: unknown, what: string): T => {
    const row = visible(rows).find((r) => r.id === wanted);
    if (!row) throw missing(what);
    return row;
  };
  const adminOnly = () => {
    if (!isAdmin) throw new Fail(403, "FORBIDDEN", "Only administrators may perform this action.");
  };
  const need = (labId: string, level: "manager" | "operator") => {
    const role = roleIn(labId);
    if (role === undefined) throw missing("lab");
    if (role !== "admin" && (level === "manager" || role !== "staff"))
      throw new Fail(403, "FORBIDDEN", `Only lab ${level}s may perform this action.`);
  };
  const audit = (name: string, type: string, entity: string, metadata: Body) =>
    db.audit.unshift({
      id: (db.audit[0]?.id ?? 0) + 1, actor_user_id: me.id, actor_email: me.email, actor_display_name: me.display_name,
      action: name, entity_type: type, entity_id: entity, metadata, created_at: ago(0),
    });
  /** Copy the given fields that differ; returns their names, like the API's `changed`. */
  const patch = <T extends object>(row: T, ...fields: (keyof T & string)[]) => {
    const changed = fields.filter((f) => body[f] !== undefined && body[f] !== row[f]);
    for (const f of changed) row[f] = body[f] as T[typeof f];
    if (changed.length > 0 && "updated_at" in row) row.updated_at = ago(0);
    return changed;
  };
  const publicDevice = ({ beat: _b, keys: _k, load: _l, ...d }: Device): DeviceOut => d;
  const status = (d: Device) => deviceStatus(d.last_seen_at === null ? null : Date.parse(d.last_seen_at), Date.now());
  const summaryOf = ({ alert_ids, ...i }: Incident): IncidentOut => ({ ...i, alert_count: alert_ids.length });
  const detail = (i: Incident) => ({
    ...summaryOf(i),
    alerts: i.alert_ids.flatMap((a) => db.alerts.find((x) => x.id === a) ?? []),
  });
  const attached = (alertId: string) => db.incidents.some((i) => i.state !== "resolved" && i.alert_ids.includes(alertId));
  const already = () => new Fail(409, "ALERT_ALREADY_ATTACHED", "This alert is already attached to the incident.");
  const move = (row: AlertOut | Incident, what: "alert" | "incident") => {
    need(row.lab_id, "operator");
    const seen = action === "acknowledge";
    if (seen ? row.state !== "open" : row.state === "resolved")
      throw new Fail(
        409, "INVALID_STATE_TRANSITION",
        `Only an open${seen ? "" : " or acknowledged"} ${what} can be ${seen ? "acknowledged" : "resolved"}.`
      );
    row.updated_at = ago(0);
    if (seen) Object.assign(row, { state: "acknowledged", acknowledged_at: ago(0), acknowledged_by: me.id });
    else Object.assign(row, { state: "resolved", resolved_at: ago(0), resolved_by: me.id });
    audit(`${what}.${row.state}`, what, row.id, { lab_id: row.lab_id, state: row.state });
  };
  if (given(query.lab_id) && roleIn(String(query.lab_id)) === undefined) throw missing("lab");

  switch (route) {
    case "GET dashboard/:id": {
      const inLab = <T extends { lab_id: string }>(rows: T[]) => where(visible(rows), query, "lab_id");
      const devices = { total: 0, never_seen: 0, online: 0, stale: 0, offline: 0 };
      for (const d of inLab(db.devices).filter((x) => x.is_active)) {
        devices.total += 1;
        devices[status(d)] += 1;
      }
      const count = (rows: { state: string }[]) => {
        const n = (state: string) => rows.filter((r) => r.state === state).length;
        return { open: n("open"), acknowledged: n("acknowledged"), resolved: n("resolved") };
      };
      return { lab_id: query.lab_id ?? null, devices, alerts: count(inLab(db.alerts)), incidents: count(inLab(db.incidents)) };
    }

    case "GET users":
      adminOnly();
      return page(
        where(db.users, query, "is_active")
          .filter((u) => has(u.email, query.q) || has(u.display_name, query.q))
          .sort((a, b) => a.email.localeCompare(b.email)),
        query
      );
    case "POST users": {
      adminOnly();
      const email = text(body.email).toLowerCase();
      if (db.users.some((u) => u.email === email))
        throw new Fail(409, "USER_EXISTS", "An account with this email already exists.");
      const user = { id: uid(), email, display_name: text(body.display_name), role: String(body.role), is_active: true };
      db.users.push(user);
      audit("user.created", "user", user.id, { email, role: user.role });
      return user;
    }
    case "PATCH users/:id": {
      adminOnly();
      const user = db.users.find((u) => u.id === id);
      if (!user) throw missing("user");
      if (user.id === me.id && (body.is_active === false || (given(body.role) && body.role !== user.role)))
        throw new Fail(409, "SELF_LOCKOUT", "You cannot deactivate or change the role of your own account.");
      const changed: string[] = patch(user, "display_name", "role", "is_active");
      if (given(body.password)) changed.push("password");
      if (changed.length > 0) audit("user.updated", "user", user.id, { email: user.email, changed });
      return user;
    }
    case "GET audit-logs":
      adminOnly();
      return page(where(db.audit, query, "action", "entity_type", "entity_id"), query);

    case "GET labs":
      return page(
        db.labs.filter((l) => roleIn(l.id) !== undefined).sort((a, b) => a.name.localeCompare(b.name)),
        query
      );
    case "POST labs":
    case "PATCH labs/:id": {
      adminOnly();
      if (db.labs.some((l) => l.id !== id && l.name === text(body.name)))
        throw new Fail(409, "LAB_EXISTS", "A lab with this name already exists.");
      if (method === "PATCH") {
        const lab = db.labs.find((l) => l.id === id);
        if (!lab) throw missing("lab");
        const changed = patch(lab, "name", "location");
        if (changed.length > 0) audit("lab.updated", "lab", lab.id, { name: lab.name, changed });
        return lab;
      }
      const lab: LabOut = {
        id: uid(), name: text(body.name), location: (body.location as string | null) ?? null, is_active: true, created_at: ago(0),
      };
      db.labs.push(lab);
      audit("lab.created", "lab", lab.id, { name: lab.name });
      return lab;
    }
    case "GET labs/:id/members":
      if (roleIn(id) === undefined) throw missing("lab");
      return db.members
        .filter((m) => m.lab_id === id)
        .flatMap((m) => {
          const u = db.users.find((x) => x.id === m.user_id);
          return u ? [{ user_id: u.id, email: u.email, display_name: u.display_name, role: m.role }] : [];
        });
    case "POST labs/:id/members": {
      need(id, "manager");
      const user = db.users.find((u) => u.id === body.user_id && u.is_active);
      if (!user) throw missing("user");
      const role = String(body.role);
      const member = db.members.find((m) => m.lab_id === id && m.user_id === user.id);
      if (member) member.role = role;
      else db.members.push({ lab_id: id, user_id: user.id, role });
      audit(member ? "lab.member_updated" : "lab.member_added", "lab", id, { email: user.email, role });
      return { user_id: user.id, email: user.email, display_name: user.display_name, role };
    }
    case "DELETE labs/:id/members":
      need(id, "manager");
      db.members = db.members.filter((m) => !(m.lab_id === id && m.user_id === extra));
      audit("lab.member_removed", "lab", id, { user_id: extra });
      return undefined;

    case "GET devices":
      return page(
        where(visible(db.devices), query, "lab_id", "is_active")
          .filter((d) => (has(d.hostname, query.q) || has(d.display_name, query.q)) && (!given(query.status) || status(d) === query.status))
          .sort((a, b) => a.hostname.localeCompare(b.hostname))
          .map(publicDevice),
        query
      );
    case "POST devices": {
      const labId = String(body.lab_id);
      need(labId, "manager");
      const hostname = text(body.hostname);
      if (db.devices.some((d) => d.lab_id === labId && d.hostname === hostname))
        throw new Fail(409, "DEVICE_EXISTS", "A device with this hostname is already registered in this lab.");
      const device: Device = {
        id: uid(), lab_id: labId, hostname, display_name: text(body.display_name) || null, platform: null, agent_version: null,
        is_active: true, last_seen_at: null, created_at: ago(0), updated_at: ago(0), beat: null, keys: 0, load: 0,
      };
      db.devices.push(device);
      audit("device.registered", "device", device.id, { hostname });
      return publicDevice(device);
    }
    case "GET devices/:id":
      return publicDevice(find(db.devices, id, "device"));
    case "PATCH devices/:id": {
      const device = find(db.devices, id, "device");
      need(device.lab_id, "manager");
      const changed = patch(device, "display_name", "is_active");
      if (changed.includes("is_active")) {
        // A disabled PC stops reporting; one that still has a key resumes when enabled.
        const reports = device.is_active && device.keys > 0 && device.load > 0;
        device.beat = reports ? 15 : null;
        audit(device.is_active ? "device.reactivated" : "device.deactivated", "device", device.id, { hostname: device.hostname });
      } else if (changed.length > 0) audit("device.updated", "device", device.id, { hostname: device.hostname, changed });
      return publicDevice(device);
    }
    case "GET devices/:id/metrics": {
      const end = given(query.end) ? Date.parse(String(query.end)) : Date.now();
      const start = given(query.start) ? Date.parse(String(query.start)) : end - DAY * 1000;
      return { items: readings(find(db.devices, id, "device"), start, end), next_cursor: null };
    }
    case "POST devices/:id/enrollment-token": {
      const device = find(db.devices, id, "device");
      need(device.lab_id, "manager");
      device.keys += 1;
      audit("device.enrollment_issued", "device", device.id, { hostname: device.hostname });
      return { device_id: id, credential_id: uid(), token: "DEMO-KEY-NOT-REAL", issued_at: ago(0), expires_at: null };
    }
    case "POST devices/:id/revoke-agent": {
      const device = find(db.devices, id, "device");
      need(device.lab_id, "manager");
      const revoked = device.keys;
      device.keys = 0;
      device.beat = null;
      if (revoked > 0) audit("device.credential_revoked", "device", device.id, { hostname: device.hostname });
      return { device_id: id, revoked };
    }

    case "GET alert-rules":
      return page(
        where(visible(db.rules), query, "lab_id", "is_enabled").sort((a, b) => a.name.localeCompare(b.name)),
        query
      );
    case "GET alert-rules/:id":
      return find(db.rules, id, "alert rule");
    case "POST alert-rules": {
      const labId = String(body.lab_id);
      need(labId, "manager");
      const rule: AlertRuleOut = {
        id: uid(), lab_id: labId, device_id: (body.device_id as string) ?? null, name: text(body.name), metric: String(body.metric),
        operator: "gt", threshold: Number(body.threshold), consecutive_samples: Number(body.consecutive_samples ?? 1),
        severity: String(body.severity ?? "warning"), is_enabled: body.is_enabled !== false, created_at: ago(0), updated_at: ago(0),
      };
      db.rules.push(rule);
      audit("alert_rule.created", "alert_rule", rule.id, { name: rule.name, threshold: rule.threshold });
      return rule;
    }
    case "PATCH alert-rules/:id": {
      const rule = find(db.rules, id, "alert rule");
      need(rule.lab_id, "manager");
      const changed = patch(rule, "name", "device_id", "threshold", "consecutive_samples", "severity", "is_enabled");
      if (changed.includes("is_enabled"))
        audit(rule.is_enabled ? "alert_rule.enabled" : "alert_rule.disabled", "alert_rule", rule.id, { name: rule.name });
      if (changed.some((f) => f !== "is_enabled"))
        audit("alert_rule.updated", "alert_rule", rule.id, { name: rule.name, changed });
      return rule;
    }

    case "POST alerts/:id": {
      // alerts/presence-sweep
      if (given(query.lab_id)) need(String(query.lab_id), "operator");
      else if (!isAdmin) throw new Fail(403, "FORBIDDEN", "Only administrators may sweep every lab.");
      const devices = where(visible(db.devices), query, "lab_id").filter((d) => d.is_active);
      let opened = 0;
      let resolved = 0;
      for (const d of devices) {
        for (const r of db.rules) {
          if (!r.is_enabled || r.metric !== "presence" || r.lab_id !== d.lab_id || (r.device_id ?? d.id) !== d.id) continue;
          const since = d.last_seen_at === null ? null : (Date.now() - Date.parse(d.last_seen_at)) / 1000;
          const quiet = since === null || since > r.threshold;
          const active = db.alerts.find((a) => a.rule_id === r.id && a.device_id === d.id && a.state !== "resolved");
          if (quiet && !active) {
            opened += 1;
            db.alerts.push({
              id: uid(), rule_id: r.id, lab_id: d.lab_id, device_id: d.id, triggered_value: since, threshold: r.threshold,
              severity: r.severity, state: "open", opened_at: ago(0), acknowledged_at: null, acknowledged_by: null,
              resolved_at: null, resolved_by: null, updated_at: ago(0),
            });
          } else if (!quiet && active) {
            resolved += 1;
            Object.assign(active, { state: "resolved", resolved_at: ago(0), resolved_by: null, updated_at: ago(0) });
          }
        }
      }
      return { evaluated_devices: devices.length, opened, resolved };
    }
    case "GET alerts":
      return page(
        newest(
          where(visible(db.alerts), query, "lab_id", "device_id", "rule_id", "state", "severity").filter(
            (a) => query.unattached !== true || !attached(a.id)
          ),
          "opened_at"
        ),
        query
      );
    case "GET alerts/:id":
      return find(db.alerts, id, "alert");
    case "POST alerts/:id/acknowledge":
    case "POST alerts/:id/resolve": {
      const alert = find(db.alerts, id, "alert");
      move(alert, "alert");
      return alert;
    }

    case "GET incidents":
      return page(incidentRows(visible(db.incidents), db, query).map(summaryOf), query);
    case "GET incidents/:id":
      return detail(find(db.incidents, id, "incident"));
    case "POST incidents": {
      const labId = String(body.lab_id);
      need(labId, "operator");
      const alertIds = (body.alert_ids as string[]) ?? [];
      for (const a of alertIds) if (find(db.alerts, a, "alert").lab_id !== labId) throw missing("alert");
      if (alertIds.some(attached)) throw already();
      const incident: Incident = {
        id: uid(), lab_id: labId, title: text(body.title), description: (body.description as string) ?? null,
        severity: String(body.severity), state: "open", acknowledged_at: null, acknowledged_by: null, resolved_at: null,
        resolved_by: null, resolution_notes: null, created_at: ago(0), updated_at: ago(0), alert_ids: alertIds,
      };
      db.incidents.push(incident);
      audit("incident.created", "incident", incident.id, { title: incident.title });
      return detail(incident);
    }
    case "PATCH incidents/:id": {
      const incident = find(db.incidents, id, "incident");
      need(incident.lab_id, "operator");
      const changed = patch(incident, "title", "description", "severity");
      if (changed.length > 0) audit("incident.updated", "incident", incident.id, { title: incident.title, changed });
      return detail(incident);
    }
    case "POST incidents/:id/alerts": {
      const incident = find(db.incidents, id, "incident");
      need(incident.lab_id, "operator");
      if (incident.state === "resolved")
        throw new Fail(409, "INVALID_STATE_TRANSITION", "Alerts can only be attached to an open or acknowledged incident.");
      const alert = find(db.alerts, body.alert_id, "alert");
      if (alert.lab_id !== incident.lab_id) throw missing("alert");
      if (attached(alert.id) || incident.alert_ids.includes(alert.id)) throw already();
      incident.alert_ids.push(alert.id);
      audit("incident.alert_attached", "incident", incident.id, { alert_id: alert.id });
      return detail(incident);
    }
    case "POST incidents/:id/acknowledge":
    case "POST incidents/:id/resolve": {
      const incident = find(db.incidents, id, "incident");
      move(incident, "incident");
      if (given(body.resolution_notes)) incident.resolution_notes = String(body.resolution_notes);
      return detail(incident);
    }
  }
  throw new Fail(404, "NOT_FOUND", "The demo does not have this.");
}

function incidentRows(rows: Incident[], db: Db, query: Query): Incident[] {
  return newest(where(rows, query, "lab_id", "state", "severity"), "created_at").filter(
    (i) => !given(query.device_id) || i.alert_ids.some((a) => db.alerts.find((x) => x.id === a)?.device_id === query.device_id)
  );
}

/** Same shape as `fetch`, so `request()` in api.ts treats both alike. */
export async function demoFetch(method: string, path: string, query: Query = {}, body: unknown = {}): Promise<Response> {
  const db = load();
  try {
    const result = handle(db, method, path, query, (body ?? {}) as Body);
    if (method !== "GET") save(db);
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  } catch (err) {
    if (!(err instanceof Fail)) throw err;
    return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
}

const CSV_COLUMNS = [
  "id", "lab_id", "lab_name", "title", "description", "severity", "state", "alert_count", "acknowledged_at",
  "acknowledged_by", "resolved_at", "resolved_by", "resolution_notes", "created_at", "updated_at",
] as const;

/** The incident report as a download link, with the API's guard against spreadsheet formulas. */
export function demoCsvUrl(query: Query): string {
  const db = load();
  const me = db.users.find((u) => u.id === db.me);
  const mine = db.incidents.filter(
    (i) => me?.role === "admin" || db.members.some((m) => m.lab_id === i.lab_id && m.user_id === me?.id)
  );
  const cell = (value: unknown) => {
    const raw = String(value ?? "");
    const safe = raw.split(/\r?\n/).some((line) => /^[\s\ufeff]*[=+\-@|%]/.test(line)) ? `'${raw}` : raw;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = incidentRows(mine, db, query).map((i) => {
    const row: Body = { ...i, alert_count: i.alert_ids.length, lab_name: db.labs.find((l) => l.id === i.lab_id)?.name };
    return CSV_COLUMNS.map((c) => cell(row[c])).join(",");
  });
  return `data:text/csv;charset=utf-8,${encodeURIComponent([CSV_COLUMNS.join(","), ...lines, ""].join("\r\n"))}`;
}
