import Link from "next/link";

export default function GuidePage() {
  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/dashboard">Overview</Link> / Help Guide
      </p>
      <h1>How to Use LabGuard</h1>
      <p className="page-sub">
        A plain-English guide for lab assistants, teachers, and administrators. No technical background required.
      </p>

      <div className="panel">
        <h2 className="mt0">Quick Start: Connect a Lab Computer in 3 Steps</h2>
        <ol style={{ margin: "8px 0 0", paddingLeft: "20px", lineHeight: 1.7 }}>
          <li>
            <strong>Add the computer:</strong> Open <Link href="/devices">Computers</Link>, expand{" "}
            <strong>Add a Lab Computer</strong>, choose the lab, and enter the PC&apos;s name (you can check a PC&apos;s name by typing <code>hostname</code> in Command Prompt or Terminal).
          </li>
          <li>
            <strong>Get its setup command:</strong> Click the newly added computer in the list and click{" "}
            <strong>Generate Setup Key</strong>. LabGuard shows a ready-to-paste command for Windows or Ubuntu.
          </li>
          <li>
            <strong>Run it on that lab PC:</strong> Paste the command into PowerShell (Windows) or Terminal (Ubuntu) on that lab PC. Within 30 seconds, the PC turns green (<strong>Online</strong>) and starts sending CPU, RAM, and disk readings.
          </li>
        </ol>
      </div>

      <div className="panel">
        <h2 className="mt0">What the Computer Status Colors Mean</h2>
        <div className="stack" style={{ gap: "10px", marginTop: "8px" }}>
          <div>
            <span className="badge badge-online"><span className="pulse-dot" /> Online</span>{" "}
            <span>Working normally — checked in within the last 2 minutes.</span>
          </div>
          <div>
            <span className="badge badge-stale">Delayed</span>{" "}
            <span>No check-in for 2 to 10 minutes — the PC may be restarting or have a loose network cable.</span>
          </div>
          <div>
            <span className="badge badge-offline">Offline</span>{" "}
            <span>Silent for over 10 minutes — the PC is likely powered off, disconnected, or its agent stopped.</span>
          </div>
          <div>
            <span className="badge badge-never_seen">Not connected</span>{" "}
            <span>Added to the lab list, but no setup command has been run on that PC yet.</span>
          </div>
        </div>
      </div>

      <div className="bento-grid">
        <div className="bento-card bento-col-6">
          <h2 className="bento-card-title mt0">Alerts vs. Incidents</h2>
          <p className="bento-card-subtitle">How automatic warnings turn into tracked fixes</p>
          <ul style={{ margin: "12px 0 0", paddingLeft: "18px", lineHeight: 1.65 }}>
            <li>
              <strong>Alert (<Link href="/alerts">Alerts</Link>):</strong> An automatic warning raised when a computer breaks a rule (for example, CPU over 85% or disk almost full). Click <strong>Mark as Seen</strong> while investigating, or <strong>Mark as Fixed</strong> when done.
            </li>
            <li>
              <strong>Incident (<Link href="/incidents">Incidents</Link>):</strong> A problem ticket that groups one or more alerts together so you can write down what caused the issue and how it was solved, then export it in <Link href="/reports">Reports</Link>.
            </li>
          </ul>
        </div>

        <div className="bento-card bento-col-6">
          <h2 className="bento-card-title mt0">Staff Roles &amp; Student Privacy</h2>
          <p className="bento-card-subtitle">Who can do what, and what LabGuard never collects</p>
          <ul style={{ margin: "12px 0 0", paddingLeft: "18px", lineHeight: 1.65 }}>
            <li>
              <strong>Admin:</strong> Creates staff accounts, labs, computers, setup keys, rules, and views full activity history.
            </li>
            <li>
              <strong>Staff:</strong> Adds/connects computers in assigned labs, handles alerts, and resolves incident tickets.
            </li>
            <li>
              <strong>Viewer:</strong> Read-only access to dashboards, charts, and CSV reports.
            </li>
            <li>
              <strong>100% Privacy-First:</strong> LabGuard only collects computer name, OS, CPU %, RAM %, and disk space. It <strong>never</strong> captures screens, keystrokes, personal files, browser history, or student logins.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
