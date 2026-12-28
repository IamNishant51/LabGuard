import "./landing.css";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, XIcon } from "lucide-react";
import LabRoom from "../components/LabRoom";
import { LandingHeroAuth, LandingNavAuth } from "../components/LandingAuth";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import { Button } from "../components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";

const title = "LabGuard: computer lab monitoring for colleges";
const description =
  "See which lab PCs are online, low on memory or disk space, or no longer checking in. LabGuard reads hardware numbers only. A final-year college project.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title,
  description,
  openGraph: {
    title,
    description,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "The LabGuard name above a pulse line" }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/og-image.png"],
  },
};

const SECTIONS: [label: string, href: string][] = [
  ["Privacy", "#privacy"],
  ["Alerts", "#alerts"],
  ["Setup", "#setup"],
  ["Questions", "#questions"],
];

const FOOTER_LINKS = [
  { heading: "Product", links: SECTIONS },
  {
    heading: "Help",
    links: [
      ["Help guide", "/guide"],
      ["What it collects", "/guide#collects"],
      ["System check", "/health"],
    ],
  },
];

const READS = ["Operating system", "CPU", "Memory", "Disk space", "Agent version", "Check-in time"];
const NEVER_READS = [
  "Keystrokes",
  "Screenshots",
  "Browser history",
  "Personal files",
  "Webcam or mic",
  "Student logins",
];

const VIEWS = [
  { name: "Overview", line: "See which PC needs help.", alt: "The overview page: four PCs online, one delayed, one offline, one not connected, with recent alerts and incidents" },
  { name: "Alert", line: "Open the alert and acknowledge it.", alt: "An open alert: CPU read 88.5 percent and the limit is 80 percent, with Acknowledge and Mark as fixed buttons" },
  { name: "Incident", line: "Write down how it was fixed.", alt: "An open incident for the same PC, with a box for how it was fixed" },
];

const CONNECT = [
  { system: "Windows", command: "connect.bat" },
  { system: "Ubuntu", command: "bash connect.sh" },
];

const QUESTIONS = [
  ["Will it slow the PCs down?", "It reads a few numbers every 30 seconds, then waits."],
  ["Can it control a PC?", "No. It cannot run commands, open files or shut anything down."],
  ["Does it need the internet?", "No. Once installed, the PCs only talk to your own server on the college network."],
  ["What if the server stops?", "The PCs keep working as normal. They report again when the server is back."],
];

type PhotoProps = { name: string; alt: string; width?: number; height?: number; eager?: boolean };

function Photo({ name, alt, width = 2880, height = 1620, eager = false }: PhotoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="lp-photo"
      src={`/images/${name}.webp`}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
    />
  );
}

export default function LandingPage() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-inner">
          <Link href="/" className="lp-brand">
            LabGuard
          </Link>
          <nav className="lp-nav-links" aria-label="Page sections">
            {SECTIONS.map(([label, href]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
          <LandingNavAuth links={SECTIONS} />
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-wrap">
          <div className="lp-copy">
            <h1>
              Know every lab PC. <span>Respect every student.</span>
            </h1>
            <p>Computer lab monitoring for colleges.</p>
            <div className="lp-actions">
              <LandingHeroAuth />
              <Button asChild variant="outline">
                <a href="#setup">How setup works</a>
              </Button>
            </div>
          </div>
          <LabRoom />
        </div>
      </section>

      <section id="privacy" className="lp-privacy" aria-labelledby="privacy-title">
        <Photo name="privacy-enclave" alt="A sealed metal case marked with a shield, resting on pale stone" />
        <div className="lp-wrap">
          <div className="lp-copy">
            <h2 id="privacy-title">It watches machines, not people.</h2>
            <div className="lp-reads">
              <div>
                <h3>Reads</h3>
                <ul>
                  {READS.map((item) => (
                    <li key={item}>
                      <CheckIcon size={18} aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>Never reads</h3>
                <ul>
                  {NEVER_READS.map((item) => (
                    <li key={item}>
                      <XIcon size={18} aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="alerts" className="lp-alerts" aria-labelledby="alerts-title">
        <div className="lp-wrap">
          <div className="lp-alerts-head">
            <h2 id="alerts-title">Every alert, followed until it is fixed.</h2>
            <Photo name="hero-fleet-display" alt="A desktop monitor showing a lab overview screen" />
          </div>
          <Tabs defaultValue="Overview" className="lp-views">
            <TabsList className="lp-tabs">
              {VIEWS.map(({ name }) => (
                <TabsTrigger key={name} value={name} className="lp-tab">
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            {VIEWS.map(({ name, line, alt }) => (
              <TabsContent key={name} value={name}>
                <figure>
                  <figcaption>
                    {line} <span>Demo data.</span>
                  </figcaption>
                  <Photo name={`console-${name.toLowerCase()}`} alt={alt} width={2560} height={1280} />
                </figure>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      <section id="setup" className="lp-setup" aria-labelledby="setup-title">
        <div className="lp-setup-photo">
          <div className="lp-wrap">
            <h2 id="setup-title">At home on Windows and Ubuntu.</h2>
          </div>
          <Photo name="dual-os-specs" alt="A Windows PC and an Ubuntu PC side by side on a desk, joined by a network switch" />
        </div>
        <div className="lp-setup-steps">
          <div className="lp-wrap">
            <ol>
              <li>Add the PC</li>
              <li>Generate its key</li>
              <li>Run the connect file</li>
            </ol>
            <Tabs defaultValue="Windows">
              <TabsList className="lp-tabs">
                {CONNECT.map(({ system }) => (
                  <TabsTrigger key={system} value={system} className="lp-tab">
                    {system}
                  </TabsTrigger>
                ))}
              </TabsList>
              {CONNECT.map(({ system, command }) => (
                <TabsContent key={system} value={system}>
                  <pre className="lp-code" tabIndex={0} aria-label={`Example output on ${system}`}>
                    <b>{command}</b>
                    {`
=== LabGuard agent on lab-pc-01 ===
Server address: 192.168.1.20
Setup key: ********
Server reached: http://192.168.1.20:8000
heartbeat accepted (attempt 1).`}
                  </pre>
                  <p className="lp-code-note">Example, shortened.</p>
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </div>
      </section>

      <section id="questions" className="lp-questions" aria-labelledby="questions-title">
        <div className="lp-wrap">
          <Photo name="telemetry-pulse" alt="A circuit board glowing under a sheet of frosted glass" />
          <div>
            <h2 id="questions-title">Common questions.</h2>
            <Accordion type="single" collapsible defaultValue={QUESTIONS[0][0]}>
              {QUESTIONS.map(([question, answer]) => (
                <AccordionItem key={question} value={question}>
                  <AccordionTrigger className="lp-question">{question}</AccordionTrigger>
                  <AccordionContent className="lp-answer">{answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer-cta">
            <h2>Check on your lab.</h2>
            <LandingHeroAuth />
          </div>
          <div className="lp-footer-main">
            <div>
              <Link href="/" className="lp-brand">
                LabGuard
              </Link>
              <p>Computer lab monitoring for colleges.</p>
            </div>
            <nav aria-label="Footer">
              {FOOTER_LINKS.map(({ heading, links }) => (
                <div key={heading}>
                  <h3>{heading}</h3>
                  <ul>
                    {links.map(([label, href]) => (
                      <li key={href}>
                        <Link href={href}>{label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
          <div className="lp-footer-end">
            <p>A final-year college project.</p>
            <p>Product photos are illustrations.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
