import type { Metadata } from "next";
import Link from "next/link";
import { LaptopIcon, MonitorIcon, ServerIcon, type LucideIcon } from "lucide-react";
import CopyCommand from "../../components/CopyCommand";
import { Mark } from "../../components/Kit";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const metadata: Metadata = {
  title: "Setup guide",
  description: "Set up LabGuard on one server PC and connect Windows and Ubuntu lab PCs, step by step.",
};

/** Where a step happens. Mixing these up is the easiest mistake to make. */
const PLACES = {
  server: ["On the server PC", ServerIcon],
  console: ["In LabGuard", LaptopIcon],
  lab: ["On the lab PC", MonitorIcon],
} satisfies Record<string, [string, LucideIcon]>;

type Step = { id: string; title: string; at: keyof typeof PLACES; body: React.ReactNode };

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="link">
    {children}
  </Link>
);

const PARTS: { name: string; steps: Step[] }[] = [
  {
    name: "Start the server",
    steps: [
      {
        id: "install",
        title: "Install two programs",
        at: "server",
        body: (
          <>
            <p>
              The server is one Windows PC that stays on during lab hours. Install{" "}
              <a className="link" href="https://nodejs.org">
                Node.js 22
              </a>{" "}
              and{" "}
              <a className="link" href="https://www.python.org/downloads/release/python-31210/">
                Python 3.12
              </a>
              , then connect it to the same network as the lab PCs. A cable is safest.
            </p>
            <p>
              Set sleep to <strong>Never</strong> in Settings &gt; System &gt; Power.
            </p>
          </>
        ),
      },
      {
        id: "agent-folder",
        title: "Make the folder for lab PCs",
        at: "server",
        body: (
          <>
            <p>
              Double-click <code>agent\build-kit.bat</code>. It creates{" "}
              <code>agent\dist\LabGuard-Agent</code> with three files: <code>connect.bat</code>,{" "}
              <code>connect.ps1</code> and <code>labguard-agent.exe</code>.
            </p>
            <p>
              Copy that folder to a USB drive. Windows lab PCs then need no Python and no internet. For
              Ubuntu PCs, copy the project&apos;s <code>agent</code> folder instead.
            </p>
          </>
        ),
      },
      {
        id: "start",
        title: "Start LabGuard",
        at: "server",
        body: (
          <>
            <p>
              Double-click <code>start-lan.bat</code> in the project folder. The first start needs internet
              and asks two things:
            </p>
            <ul className="list-disc pl-5">
              <li>Your email, name and a password of at least 12 characters. This is your admin account.</li>
              <li>
                Permission to add a firewall rule. Answer <code>y</code>, then <strong>Yes</strong>.
              </li>
            </ul>
            <p>When it is ready, it prints the server&apos;s address. Yours will be different:</p>
            <pre className="command my-3" tabIndex={0} aria-label="Example output from the server">
              {`From other PCs   : http://192.168.1.20:3000
Agent server     : http://192.168.1.20:8000`}
            </pre>
            <p>
              Write the number down. Keep the <strong>LabGuard API</strong> and <strong>LabGuard Web</strong>{" "}
              windows open, because closing them stops the server.
            </p>
          </>
        ),
      },
      {
        id: "reach",
        title: "Check that a lab PC can reach it",
        at: "lab",
        body: (
          <>
            <p>
              Open a browser on any lab PC and go to this address, with your server&apos;s number in place
              of <code>SERVER-IP</code>:
            </p>
            <CopyCommand>http://SERVER-IP:3000/health</CopyCommand>
            <p>
              It must say <strong>The server is working</strong>. If it does not,{" "}
              <a className="link" href="#help">
                fix that first
              </a>
              .
            </p>
          </>
        ),
      },
    ],
  },
  {
    name: "Connect a lab PC",
    steps: [
      {
        id: "lab",
        title: "Create your lab",
        at: "console",
        body: (
          <p>
            Sign in, then open <A href="/admin">Admin</A> &gt; <strong>Labs</strong> &gt;{" "}
            <strong>New lab</strong>. You can add staff and viewer accounts there too.
          </p>
        ),
      },
      {
        id: "add",
        title: "Add the PC",
        at: "console",
        body: (
          <>
            <p>
              On the lab PC, run <code>hostname</code> in Command Prompt or a terminal. That is its name.
            </p>
            <p>
              In LabGuard, open <A href="/devices">Computers</A> &gt; <strong>Add computer</strong>, choose
              the lab and type the name.
            </p>
          </>
        ),
      },
      {
        id: "key",
        title: "Generate its setup key",
        at: "console",
        body: (
          <p>
            Open that computer&apos;s page and choose <strong>Generate setup key</strong>. The key is shown
            once, so leave the page open. Every PC needs its own key.
          </p>
        ),
      },
      {
        id: "connect",
        title: "Run the connect file",
        at: "lab",
        body: (
          <>
            <Tabs defaultValue="windows" className="gap-4">
              <TabsList>
                <TabsTrigger value="windows">Windows</TabsTrigger>
                <TabsTrigger value="ubuntu">Ubuntu</TabsTrigger>
              </TabsList>
              <TabsContent value="windows" className="grid gap-3 text-[15px]">
                <p>
                  Copy <code>LabGuard-Agent</code> from the USB drive to the desktop and double-click{" "}
                  <code>connect.bat</code>.
                </p>
              </TabsContent>
              <TabsContent value="ubuntu" className="text-[15px]">
                <p>Install Python 3.12 support. The first run needs internet.</p>
                <CopyCommand>sudo apt install python3.12-venv</CopyCommand>
                <p>
                  Open a terminal in the <code>agent</code> folder and run:
                </p>
                <CopyCommand>bash ./connect.sh</CopyCommand>
              </TabsContent>
            </Tabs>
            <p>Enter the server&apos;s number, then paste the key. A connected PC looks like this:</p>
            <pre className="command my-3" tabIndex={0} aria-label="Example output from the agent">
              {`=== LabGuard agent on lab-pc-01 ===
Server address (example: 192.168.1.20): 192.168.1.20
Server reached: http://192.168.1.20:8000
...
heartbeat accepted (attempt 1).`}
            </pre>
            <p className="flex flex-wrap items-center gap-x-1.5">
              Within 30 seconds its page shows <Mark kind="online" className="font-medium" />
            </p>
            <p>Leave the window open. Closing it stops the readings.</p>
          </>
        ),
      },
    ],
  },
  {
    name: "Finish",
    steps: [
      {
        id: "rules",
        title: "Choose what raises an alert",
        at: "console",
        body: (
          <p>
            Open <A href="/alert-rules">Alert rules</A> &gt; <strong>New rule</strong> and pick a ready-made
            limit: high CPU, high RAM, full disk or PC offline.
          </p>
        ),
      },
      {
        id: "test",
        title: "Test it once",
        at: "lab",
        body: (
          <p>
            Close the agent window. The PC turns Delayed after 2 minutes, and your offline rule raises an
            alert. Run the connect file again with the same key, and the alert clears by itself.
          </p>
        ),
      },
    ],
  },
];

const PROBLEMS: [string, React.ReactNode][] = [
  [
    "A lab PC cannot open the server's address",
    <>
      Check that it opens on the server itself. Then check that both PCs are on the same network, run{" "}
      <code>start-lan.bat</code> again and answer <code>y</code> to the firewall question. Many college
      Wi-Fi networks keep devices apart, so try a cable.
    </>,
  ],
  [
    "It printed the wrong address",
    <>
      Turn off any VPN. You can also set the address yourself in PowerShell, inside the project folder:
      <CopyCommand>{`$env:LABGUARD_LAN_IP = "192.168.1.20"; .\\start-lan.bat`}</CopyCommand>
    </>,
  ],
  [
    "The server refused the setup key",
    "The key was mistyped or revoked, or the PC is disabled. Generate a new key on that PC's page.",
  ],
  [
    "Windows or the antivirus stops labguard-agent.exe",
    "The file is not signed, so this can happen. Ask the lab in-charge to allow it. Do not turn the antivirus off.",
  ],
  [
    "Port 8000 is already in use",
    "LabGuard is already running. Close the earlier LabGuard API and LabGuard Web windows, then start again.",
  ],
  [
    "The server's address changed",
    <>
      Run <code>start-lan.bat</code> again and note the new number. Then run the connect file on each lab PC
      with the new address and the same key.
    </>,
  ],
];

const STEPS = PARTS.flatMap((part) => part.steps);

export default function SetupPage() {
  return (
    <div className="pb-10">
      <header className="grid items-end gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,46%)]">
        <div className="md:pb-10">
          <h1 className="text-[clamp(34px,4.4vw,54px)]! leading-[1.04]!">Set up LabGuard</h1>
          <p className="mt-4 max-w-[36ch] text-[17px] text-muted-foreground">
            One PC runs the server. Every lab PC runs a small agent that reports to it.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild>
              <a href="#install">Start with step 1</a>
            </Button>
            <Button asChild variant="outline">
              <a href="#connect">Connect a PC</a>
            </Button>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/lab-desk.webp"
          alt="A Windows PC and an Ubuntu PC on one desk, joined by a network switch"
          width={2880}
          height={1405}
          className="h-auto w-full"
        />
      </header>

      <p className="mt-10 rounded-2xl bg-secondary px-6 py-5 text-[15px]">
        <strong className="font-semibold">Before you start:</strong> get the lab in-charge&apos;s permission
        and agree which PCs you may use. Only want a look around? Run <code>start.bat</code> on your own PC
        for made-up demo data.
      </p>

      <div className="mt-12 grid gap-x-16 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Steps" className="max-lg:hidden">
          <ol className="sticky top-8 grid gap-0.5">
            {STEPS.map(({ id, title }, i) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex gap-3 rounded-lg px-3 py-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <span className="w-4 shrink-0 text-right tabular-nums">{i + 1}</span>
                  {title}
                </a>
              </li>
            ))}
            <li>
              <a
                href="#help"
                className="flex rounded-lg py-1.5 pl-10 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                If something fails
              </a>
            </li>
          </ol>
        </nav>

        <div className="min-w-0">
          {PARTS.map(({ name, steps }) => (
            <section key={name} aria-label={name} className="mb-14">
              <h2 className="mb-2 text-[26px]! tracking-[-0.03em]!">{name}</h2>
              <ol>
                {steps.map(({ id, title, at, body }) => {
                  const [place, Icon] = PLACES[at];
                  return (
                    <li
                      key={id}
                      id={id}
                      className="grid scroll-mt-20 grid-cols-[36px_minmax(0,1fr)] gap-x-4 border-b py-7 last:border-0 sm:gap-x-6"
                    >
                      <span className="grid size-9 place-items-center rounded-full bg-foreground text-[15px] font-semibold text-background tabular-nums">
                        {STEPS.findIndex((step) => step.id === id) + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-1">
                          <h3 className="text-[19px] tracking-[-0.02em]">{title}</h3>
                          <p className="flex items-center gap-2 text-muted-foreground">
                            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                            {place}
                          </p>
                        </div>
                        <div className="mt-2 grid max-w-[68ch] gap-3 text-[15px]">{body}</div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}

          <section id="help" aria-labelledby="help-title" className="scroll-mt-20">
            <h2 id="help-title" className="mb-2 text-[26px]! tracking-[-0.03em]!">
              If something fails
            </h2>
            <Accordion type="single" collapsible>
              {PROBLEMS.map(([problem, fix]) => (
                <AccordionItem key={problem} value={problem}>
                  <AccordionTrigger className="py-4 text-[16px]">{problem}</AccordionTrigger>
                  <AccordionContent className="max-w-[68ch] text-[15px]">{fix}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>

          <section aria-labelledby="stop-title" className="mt-14">
            <h2 id="stop-title" className="mb-3 text-[26px]! tracking-[-0.03em]!">
              Remove it again
            </h2>
            <div className="grid max-w-[68ch] gap-3 text-[15px]">
              <p>
                Close the agent window and delete its folder. It installs nothing on the lab PC. Then choose{" "}
                <strong>Revoke key</strong> on that computer&apos;s page.
              </p>
              <p>On the server, close both windows. This removes the firewall rule, in PowerShell as administrator:</p>
              <CopyCommand>Remove-NetFirewallRule -DisplayName &quot;LabGuard LAN&quot;</CopyCommand>
              <p className="text-muted-foreground">
                Traffic inside the lab uses plain HTTP, so use this setup only on a trusted lab network.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
