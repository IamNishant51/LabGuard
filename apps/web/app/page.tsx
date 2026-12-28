import "./landing.css";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, XIcon } from "lucide-react";
import LabRoom from "../components/LabRoom";
import { LandingHeroAuth, LandingNavAuth } from "../components/LandingAuth";
import LandingMotion from "../components/LandingMotion";
import { Logo } from "../components/Logo";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import { Button } from "../components/ui/button";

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
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "The LabGuard logo and name" }],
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
  ["Setup", "/setup"],
  ["Questions", "#questions"],
];

const FOOTER_LINKS = [
  { heading: "Explore", links: SECTIONS },
  {
    heading: "Help",
    links: [
      ["Setup guide", "/setup"],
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

const QUESTIONS = [
  ["Will it slow the PCs down?", "It reads a few numbers every 30 seconds, then waits."],
  ["Can it control a PC?", "No. It cannot run commands, open files or shut anything down."],
  ["Does it need the internet?", "No. Once installed, the PCs only talk to your own server on the college network."],
  ["What if the server stops?", "The PCs keep working as normal. They report again when the server is back."],
];

type PhotoProps = { name: string; alt: string; width: number; height: number; className?: string };

/** Cut-out photos: no background of their own, so they sit on either theme. */
function Photo({ name, alt, width, height, className }: PhotoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={`/images/${name}.webp`}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
    />
  );
}

export default function LandingPage() {
  return (
    <div className="lp">
      <LandingMotion />
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-inner">
          <Link href="/" className="lp-brand">
            <Logo />
          </Link>
          <nav className="lp-nav-links" aria-label="Page sections">
            {SECTIONS.map(([label, href]) => (
              <Link key={href} href={href}>
                {label}
              </Link>
            ))}
          </nav>
          <LandingNavAuth links={SECTIONS} />
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-in">
          <div className="lp-copy">
            <h1>
              Know every lab PC. <span>Respect every student.</span>
            </h1>
            <div className="lp-actions">
              <LandingHeroAuth />
              <Button asChild variant="outline">
                <Link href="/setup">How setup works</Link>
              </Button>
            </div>
          </div>
          <LabRoom />
        </div>
      </section>

      <section id="privacy" className="lp-privacy" aria-labelledby="privacy-title">
        <div className="lp-wrap">
          <div className="lp-float" data-drift="0.14">
            <Photo name="privacy" alt="A monitor showing three level bars, with a padlock in front of its stand" width={1112} height={1123} />
          </div>
          <div className="lp-copy" data-drift="0.03">
            <h2 id="privacy-title" data-words>It watches machines, not people.</h2>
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
          <div data-drift="-0.06">
            <h2 id="alerts-title" data-words>
              Every alert, followed until it is fixed.
            </h2>
          </div>
          <div className="lp-monitor" data-drift="0.05">
            <Photo name="lab-monitor" alt="A desktop monitor showing a lab overview screen" width={1183} height={1216} />
          </div>
        </div>
      </section>

      <section id="setup" className="lp-setup" aria-labelledby="setup-title">
        <div className="lp-setup-copy" data-drift="-0.05">
          <h2 id="setup-title" data-words>
            At home on Windows and Ubuntu.
          </h2>
          <Button asChild>
            <Link href="/setup">Open the setup guide</Link>
          </Button>
        </div>
        <Photo
          className="lp-desk"
          name="lab-desk"
          alt="A Windows PC and an Ubuntu PC side by side on a desk, joined by a network switch"
          width={2880}
          height={1405}
        />
      </section>

      <section id="questions" className="lp-questions" aria-labelledby="questions-title">
        <div className="lp-wrap">
          <div className="lp-float" data-drift="0.1">
            <Photo name="questions" alt="Cards in an oak holder, the front one with a question mark, beside a network cable" width={1205} height={1072} />
          </div>
          <div>
            <h2 id="questions-title" data-words>Common questions.</h2>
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

      {/* Always the evening version of the page, in both themes. */}
      <footer className="lp-footer dark">
        <div className="lp-footer-in">
          <div className="lp-wrap">
            <div className="lp-footer-top">
              <div className="lp-footer-cta">
                <h2>Check on your lab.</h2>
                <div className="lp-actions">
                  <LandingHeroAuth />
                  <Button asChild variant="outline">
                    <Link href="/setup">Set up a lab</Link>
                  </Button>
                </div>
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
          </div>
          <p className="lp-name" aria-hidden="true">
            {"LabGuard".split("").map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </p>
        </div>
      </footer>
    </div>
  );
}
