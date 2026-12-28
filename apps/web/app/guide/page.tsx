import Link from "next/link";
import { Facts, Mark, PageHeader } from "../../components/Kit";

const STATUSES = [
  ["online", "Checked in within the last 2 minutes."],
  ["stale", "Quiet for 2 to 10 minutes. It may be restarting, or a cable may be loose."],
  ["offline", "Quiet for over 10 minutes. Check its power, its network and the agent window."],
  ["never_seen", "Added to the list, but it has never checked in."],
] as const;

function Topic({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="grid scroll-mt-20 gap-x-12 gap-y-3 border-t py-9 text-[15px] md:grid-cols-[200px_minmax(0,1fr)]"
    >
      <h2 id={id} className="scroll-mt-20">
        {title}
      </h2>
      <div className="max-w-[68ch]">{children}</div>
    </section>
  );
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="link">
    {children}
  </Link>
);

export default function GuidePage() {
  return (
    <>
      <PageHeader title="How to use LabGuard" sub="For lab assistants, teachers and admins." />

      <Topic id="connect" title="Connect a lab PC">
        <p className="mb-3">
          First time? The{" "}
          <Link href="/setup" className="link">
            setup guide
          </Link>{" "}
          covers every step, from installing the server to fixing problems.
        </p>
        <ol className="grid list-decimal gap-3 pl-5 marker:text-muted-foreground">
          <li>
            Start the server with <code>start-lan.bat</code>. Starting it with <code>start.bat</code>{" "}
            keeps LabGuard on that one PC.
          </li>
          <li>
            Open <A href="/devices">Computers</A>, choose <strong>Add computer</strong>, pick the lab
            and type the PC&apos;s name. Typing <code>hostname</code> in Command Prompt or a terminal
            shows the name.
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
      </Topic>

      <Topic id="statuses" title="What each status means">
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[max-content_minmax(0,1fr)]">
          {STATUSES.map(([kind, text]) => (
            <div key={kind} className="sm:contents">
              <dt className="font-medium">
                <Mark kind={kind} />
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </Topic>

      <Topic id="alerts" title="Alerts and incidents">
        <ul className="grid gap-3">
          <li>
            An <A href="/alerts">alert</A> opens by itself when a computer crosses a limit in{" "}
            <A href="/alert-rules">Alert rules</A>, such as CPU over 85%. It clears by itself when the
            computer recovers.
          </li>
          <li>
            Choose <strong>Acknowledge</strong> while you look into it, or{" "}
            <strong>Mark as fixed</strong> when you are done.
          </li>
          <li>
            An <A href="/incidents">incident</A> groups alerts about one problem. Write down how it was
            fixed, then export the list from <A href="/reports">Reports</A>.
          </li>
        </ul>
      </Topic>

      <Topic id="roles" title="Who can do what">
        <Facts
          items={[
            ["Admin", "Creates accounts and labs, and can do everything below in every lab."],
            [
              "Staff",
              "Handles alerts and incidents in the labs they belong to. To let someone add computers and set rules too, give them the Admin role inside that lab.",
            ],
            ["Viewer", "Looks at pages and downloads reports. Cannot change anything."],
          ]}
        />
      </Topic>

      <Topic id="collects" title="What LabGuard collects">
        <p>
          Operating system, CPU, memory and disk use, the agent version and the check-in time. Staff
          type the computer name. It never collects screens, keystrokes, personal files, browser
          history or student logins.
        </p>
      </Topic>
    </>
  );
}
