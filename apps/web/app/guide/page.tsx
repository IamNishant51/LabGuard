import Link from "next/link";

export default function GuidePage() {
  return (
    <div className="fade-in">
      <p className="crumb">
        <Link href="/dashboard">Overview</Link> / Help Guide
      </p>
      <h1>How to use LabGuard</h1>
      <p className="page-sub">For lab assistants, teachers and admins.</p>

      <div className="panel">
        <h2>Connect a lab computer</h2>
        <ol className="steps">
          <li>
            Start the server with <code>start-lan.bat</code>. Starting it with{" "}
            <code>start.bat</code> keeps LabGuard on that one PC.
          </li>
          <li>
            Open <Link href="/devices">Computers</Link>, choose <strong>Add a lab computer</strong>,
            pick the lab and type the PC&apos;s name. Typing <code>hostname</code> in Command Prompt
            or a terminal shows the name.
          </li>
          <li>
            Open that computer&apos;s page and choose <strong>Generate setup key</strong>.
          </li>
          <li>
            On the lab PC, open the <code>LabGuard-Agent</code> folder, double-click{" "}
            <code>connect.bat</code>, then enter the server address and the key.
          </li>
          <li>The PC turns Online within 30 seconds. Closing its window stops reporting.</li>
        </ol>
      </div>

      <div className="panel">
        <h2 className="mt0">What each status means</h2>
        <div className="stack" style={{ gap: "10px", marginTop: "8px" }}>
          <div>
            <span className="badge badge-online"><span className="pulse-dot" /> Online</span>{" "}
            <span>Checked in within the last 2 minutes.</span>
          </div>
          <div>
            <span className="badge badge-stale">Delayed</span>{" "}
            <span>Quiet for 2 to 10 minutes. It may be restarting, or a cable may be loose.</span>
          </div>
          <div>
            <span className="badge badge-offline">Offline</span>{" "}
            <span>Quiet for over 10 minutes. Check its power, its network and the agent window.</span>
          </div>
          <div>
            <span className="badge badge-never_seen">Not connected</span>{" "}
            <span>Added to the list, but it has never checked in.</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>Alerts and incidents</h2>
        <ul className="steps">
          <li>
            An <Link href="/alerts">alert</Link> opens by itself when a computer crosses a limit in{" "}
            <Link href="/alert-rules">Alert rules</Link>, such as CPU over 85%. It clears by itself
            when the computer recovers.
          </li>
          <li>
            Choose <strong>Acknowledge</strong> while you look into it, or{" "}
            <strong>Mark as fixed</strong> when you are done.
          </li>
          <li>
            An <Link href="/incidents">incident</Link> groups alerts about one problem. Write down
            how it was fixed, then export the list from <Link href="/reports">Reports</Link>.
          </li>
        </ul>
      </div>

      <div className="panel">
        <h2>Who can do what</h2>
        <dl className="kv">
          <dt>Admin</dt>
          <dd>Creates accounts and labs, and can do everything below in every lab.</dd>
          <dt>Staff</dt>
          <dd>
            Handles alerts and incidents in the labs they belong to. To let someone add computers and
            set rules too, give them the Admin role inside that lab.
          </dd>
          <dt>Viewer</dt>
          <dd>Looks at pages and downloads reports. Cannot change anything.</dd>
        </dl>
      </div>

      <div className="panel">
        <h2 id="collects">What LabGuard collects</h2>
        <p>
          Operating system, CPU, memory and disk use, the agent version and the check-in time. Staff
          type the computer name. It never collects screens, keystrokes, personal files, browser
          history or student logins.
        </p>
      </div>
    </div>
  );
}
