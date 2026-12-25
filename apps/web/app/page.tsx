import Link from "next/link";
import { LandingHeroAuth, LandingNavAuth } from "../components/LandingAuth";
import {
  ActivityIcon,
  AlertTriangleIcon,
  BuildingIcon,
  CheckCircleIcon,
  CpuIcon,
  HardDriveIcon,
  MonitorIcon,
  ServerIcon,
  ShieldAlertIcon,
} from "../components/Icons";

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: "LabGuard • Collegiate Computer Lab Fleet Monitoring",
  description:
    "Enterprise-grade workstation fleet intelligence and privacy-first monitoring for university computer labs.",
  openGraph: {
    title: "LabGuard • Collegiate Computer Lab Fleet Monitoring",
    description:
      "Enterprise-grade workstation fleet intelligence and privacy-first monitoring for university computer labs.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "LabGuard Fleet Intelligence Console",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "LabGuard • Collegiate Computer Lab Fleet Monitoring",
    description:
      "Enterprise-grade workstation fleet intelligence and privacy-first monitoring for university computer labs.",
    images: ["/og-image.png"],
  },
};

export default function LandingPage() {
  return (
    <div className="apple-landing">
      {/* 1. Frosted Navigation Bar */}
      <header className="apple-frosted-nav" aria-label="Main Navigation">
        <div className="apple-frosted-nav-inner">
          <Link href="/" className="apple-nav-brand">
            <span className="apple-nav-title">LabGuard</span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="apple-desktop-nav" aria-label="Sections">
            <a href="#overview" className="apple-nav-link">
              Overview
            </a>
            <a href="#telemetry" className="apple-nav-link">
              What It Checks
            </a>
            <a href="#privacy" className="apple-nav-link">
              Student Privacy
            </a>
            <a href="#alerts" className="apple-nav-link">
              How It Works
            </a>
            <a href="#specs" className="apple-nav-link">
              Supported PCs
            </a>
          </nav>

          {/* Dynamic Auth Actions (Login if logged out, Console if logged in) */}
          <LandingNavAuth />
        </div>
      </header>

      {/* 2. Hero Tile (Canvas Pure White #ffffff) */}
      <section id="overview" className="apple-tile apple-tile-light apple-hero-section">
        <div className="apple-tile-inner">
          <h1 className="apple-hero-display apple-hero-reveal">
            <span>Know every lab PC.</span>
            <span className="apple-hero-display-secondary">Respect every student.</span>
          </h1>
          <p className="apple-lead apple-hero-reveal">
            Simple computer lab monitoring for colleges. Check which PCs are online,
            spot slow CPU, RAM, or full disks early — with zero student spying.
          </p>
          <LandingHeroAuth />

          {/* Studio Display Hardware Render with Apple Product Shadow */}
          <div className="apple-hero-media apple-product-shadow apple-hero-media-reveal">
            <picture>
              <source
                srcSet="/images/hero-fleet-display.webp"
                type="image/webp"
              />
              <img
                src="/images/hero-fleet-display.png"
                alt="LabGuard Fleet Monitoring Console on Studio Display"
                width={1920}
                height={1080}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="apple-media-img"
              />
            </picture>
          </div>

          {/* Museum Product Frame with Live Telemetry Table */}
          <div className="apple-product-frame apple-product-shadow" style={{ marginTop: "36px" }}>
            {/* Window Chrome */}
            <div className="apple-mock-chrome">
              <div className="apple-mock-dots-cluster">
                <span className="apple-mock-dot red" />
                <span className="apple-mock-dot yellow" />
                <span className="apple-mock-dot green" />
                <span className="apple-mock-host">
                  labguard.campus.internal • Fleet Command (Sample Preview)
                </span>
              </div>
              <div className="apple-mock-status-pill">
                Sample Preview · Illustrative Data
              </div>
            </div>

            {/* Mock Dashboard Body */}
            <div className="apple-mock-body">
              <div className="apple-mock-stats">
                <div className="apple-mock-stat-card">
                  <div className="apple-mock-stat-label">Turing Lab 101</div>
                  <div className="apple-mock-stat-value" data-numeric="true">32 / 32</div>
                  <div className="apple-mock-stat-sub ok">
                    100% Reporting • 0 Critical
                  </div>
                </div>

                <div className="apple-mock-stat-card">
                  <div className="apple-mock-stat-label">
                    Ada Lovelace Hall 204
                  </div>
                  <div className="apple-mock-stat-value" data-numeric="true">24 / 24</div>
                  <div className="apple-mock-stat-sub ok">
                    All Workstations Healthy
                  </div>
                </div>

                <div className="apple-mock-stat-card">
                  <div className="apple-mock-stat-label">Privacy Shield</div>
                  <div className="apple-mock-stat-value" style={{ color: "var(--apple-primary)" }}>
                    Active
                  </div>
                  <div className="apple-mock-stat-sub">
                    Zero Keystrokes / Screens
                  </div>
                </div>
              </div>

              {/* Workstations Sample Table with Responsive Scroll */}
              <div className="apple-mock-table-wrap">
                <div className="apple-mock-scroll-hint">
                  ← Scroll table to view all columns →
                </div>
                <div className="apple-mock-table-grid">
                  <div className="apple-mock-table-head">
                    <span>Workstation Host</span>
                    <span>Operating System</span>
                    <span>Heartbeat Pulse</span>
                    <span>CPU / RAM Load</span>
                    <span style={{ textAlign: "right" }}>Agent Status</span>
                  </div>
                  {[
                    {
                      host: "turing-pc-01.cs.campus",
                      os: "Windows 11 Pro",
                      pulse: "2s ago",
                      cpu: "14%",
                      ram: "4.2 / 16 GB",
                      status: "Online",
                    },
                    {
                      host: "turing-pc-02.cs.campus",
                      os: "Ubuntu 24.04 LTS",
                      pulse: "4s ago",
                      cpu: "8%",
                      ram: "3.8 / 16 GB",
                      status: "Online",
                    },
                    {
                      host: "turing-pc-03.cs.campus",
                      os: "Windows 11 Pro",
                      pulse: "1s ago",
                      cpu: "21%",
                      ram: "5.1 / 16 GB",
                      status: "Online",
                    },
                  ].map((row, idx) => (
                    <div key={idx} className="apple-mock-table-row">
                      <span className="apple-mock-host-cell">
                        {row.host}
                      </span>
                      <span className="apple-mock-os-cell">{row.os}</span>
                      <span className="apple-mock-pulse-cell" data-numeric="true">
                        ● {row.pulse}
                      </span>
                      <span data-numeric="true">
                        {row.cpu} CPU • {row.ram}
                      </span>
                      <span style={{ textAlign: "right" }}>
                        <span className="apple-mock-badge-online">
                          {row.status}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Tile 2 (Dark Canvas #272729) - What It Checks */}
      <section id="telemetry" className="apple-tile apple-tile-dark-1">
        <div className="apple-tile-inner">
          <h2 className="apple-display-lg">
            Every lab computer. Checked every 30 seconds.
          </h2>
          <p className="apple-lead apple-lead-muted">
            A tiny background helper checks only basic hardware health (CPU, memory,
            and disk space) so lab staff can fix slow or offline PCs before class begins.
          </p>
          <div className="apple-cta-group">
            <Link href="/devices" className="apple-btn-primary">
              Open Lab Computers
            </Link>
            <Link href="/guide" className="apple-text-link-on-dark">
              Read 3-Step Staff Guide <span aria-hidden="true">→</span>
            </Link>
          </div>

          {/* Dark Showcase Frame with Product Shadow */}
          <div className="apple-product-frame-dark apple-product-shadow">
            <div className="apple-mock-chrome-dark">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <ActivityIcon size={16} />
                <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>
                  Telemetry Stream • Sample Snapshot
                </span>
              </div>
              <span className="apple-mock-freq-badge" data-numeric="true">
                Default cadence: 30s heartbeat
              </span>
            </div>

            {/* Pulse Architecture Visual */}
            <div className="apple-media-banner">
              <picture>
                <source
                  srcSet="/images/telemetry-pulse.webp"
                  type="image/webp"
                />
                <img
                  src="/images/telemetry-pulse.png"
                  alt="Telemetry Pulse Architecture Illustration"
                  width={1920}
                  height={1080}
                  loading="lazy"
                  decoding="async"
                  className="apple-media-img"
                  style={{ maxHeight: "380px" }}
                />
              </picture>
            </div>

            <div style={{ padding: "24px" }}>
              <div className="apple-mock-telemetry-grid">
                <div className="apple-mock-telemetry-card">
                  <div className="apple-mock-telemetry-header">
                    <CpuIcon size={18} />
                    <span>CPU Load Tracking</span>
                  </div>
                  <div className="apple-mock-telemetry-val" data-numeric="true">12.4%</div>
                  <p className="apple-mock-telemetry-desc">
                    Normalized load across all active lab cores. No process command
                    lines or user names sampled.
                  </p>
                </div>

                <div className="apple-mock-telemetry-card">
                  <div className="apple-mock-telemetry-header">
                    <ServerIcon size={18} />
                    <span>Memory Headroom</span>
                  </div>
                  <div className="apple-mock-telemetry-val" data-numeric="true">76.8%</div>
                  <p className="apple-mock-telemetry-desc">
                    Available RAM headroom across lab workstations. Flags leak
                    saturation before practicals begin.
                  </p>
                </div>

                <div className="apple-mock-telemetry-card">
                  <div className="apple-mock-telemetry-header">
                    <HardDriveIcon size={18} />
                    <span>Disk Capacity Health</span>
                  </div>
                  <div className="apple-mock-telemetry-val" data-numeric="true">342 GB</div>
                  <p className="apple-mock-telemetry-desc">
                    Root partition free space monitored via standard OS storage
                    APIs. Zero personal file inspection.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Tile 3 (Parchment Canvas #f5f5f7) - Privacy & Security */}
      <section id="privacy" className="apple-tile apple-tile-parchment">
        <div className="apple-tile-inner">
          <h2 className="apple-display-lg">
            We check the computer. Never the student.
          </h2>
          <p className="apple-lead">
            LabGuard only reads hardware health numbers. It cannot view screens,
            keystrokes, student files, or browser history.
          </p>

          {/* Titanium Security Enclave Visual */}
          <div className="apple-showcase-media apple-product-shadow" style={{ background: "#ffffff" }}>
            <picture>
              <source
                srcSet="/images/privacy-enclave.webp"
                type="image/webp"
              />
              <img
                src="/images/privacy-enclave.png"
                alt="Hardware Cryptographic Shield Security Enclave"
                width={1920}
                height={1080}
                loading="lazy"
                decoding="async"
                className="apple-media-img"
                style={{ maxHeight: "420px" }}
              />
            </picture>
          </div>

          <div className="apple-utility-grid-3">
            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <ShieldAlertIcon size={22} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                Zero Surveillance Architecture
              </h3>
              <p
                className="apple-body"
                style={{ margin: 0, color: "var(--apple-ink-muted-80)" }}
              >
                No keystroke loggers, no screen frame capture, no browser history
                inspection, no webcam or microphone drivers. The agent physically
                contains zero surveillance capabilities in code or dependencies.
              </p>
            </div>

            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <ServerIcon size={22} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                Revocable Hardware Tokens
              </h3>
              <p
                className="apple-body"
                style={{ margin: 0, color: "var(--apple-ink-muted-80)" }}
              >
                Every workstation enrolls with a unique per-device token hashed
                with SHA-256. Raw secrets are shown once at setup and never logged.
                Instant one-click revocation from the admin console.
              </p>
            </div>

            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <BuildingIcon size={22} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                FERPA & Institutional Governance
              </h3>
              <p
                className="apple-body"
                style={{ margin: 0, color: "var(--apple-ink-muted-80)" }}
              >
                Engineered specifically for university CIOs and lab administrators.
                Auditable change history records configuration updates, role changes,
                and alert rule modifications for campus oversight.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Tile 4 (Dark Canvas 2: #2a2a2c) - How It Works */}
      <section id="alerts" className="apple-tile apple-tile-dark-2">
        <div className="apple-tile-inner">
          <h2 className="apple-display-lg">
            Spot problems before the 9 AM lab starts.
          </h2>
          <p className="apple-lead apple-lead-muted">
            Set simple rules once — like &ldquo;warn me if disk is over 90%&rdquo; or
            &ldquo;warn me if a PC goes offline&rdquo; — and track fixes in one place.
          </p>
          <div className="apple-cta-group">
            <Link href="/alert-rules" className="apple-btn-primary">
              Set Up Alert Rules
            </Link>
            <Link href="/incidents" className="apple-btn-secondary-pill-dark">
              View Problem Tickets
            </Link>
          </div>

          {/* 3-Step Workflow Frame */}
          <div className="apple-product-frame-dark apple-product-shadow">
            <div className="apple-mock-chrome-dark">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <AlertTriangleIcon size={18} />
                <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                  How LabGuard Works in 3 Easy Steps
                </span>
              </div>
              <span className="apple-mock-freq-badge">
                No Technical Setup Needed
              </span>
            </div>

            <div style={{ padding: "24px" }}>
              <div className="apple-mock-pipeline-grid">
                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    Step 1 · Add Computer
                  </div>
                  <div className="apple-mock-pipeline-title">
                    Register Lab PC
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    Pick a lab room, type the PC&apos;s name, and click Generate Setup Key
                    to get a ready-to-paste command.
                  </p>
                </div>

                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    Step 2 · Automatic Checks
                  </div>
                  <div className="apple-mock-pipeline-title">
                    Live Health &amp; Rules
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    The PC checks in every 30 seconds. Alerts only trigger when a limit
                    is crossed multiple times in a row.
                  </p>
                </div>

                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    Step 3 · Fix &amp; Report
                  </div>
                  <div className="apple-mock-pipeline-title">
                    Track &amp; Export
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    Mark alerts as seen, group them into an incident ticket with fix notes,
                    and download clean CSV reports for Excel.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Tile 5 (Pure White Canvas #ffffff) - Engineering & Specs */}
      <section id="specs" className="apple-tile apple-tile-light">
        <div className="apple-tile-inner">
          <h2 className="apple-display-lg">
            Engineered for campus infrastructure.
          </h2>
          <p className="apple-lead">
            Standard library first. Zero runtime bloat. Rock-solid stability on
            Windows 11 and Ubuntu LTS.
          </p>

          {/* Dual-OS Studio Photography */}
          <div className="apple-showcase-media apple-product-shadow" style={{ background: "#f5f5f7" }}>
            <picture>
              <source
                srcSet="/images/dual-os-specs.webp"
                type="image/webp"
              />
              <img
                src="/images/dual-os-specs.png"
                alt="Windows 11 and Ubuntu LTS Dual-Monitor Studio Setup"
                width={1920}
                height={1080}
                loading="lazy"
                decoding="async"
                className="apple-media-img"
                style={{ maxHeight: "440px" }}
              />
            </picture>
          </div>

          <div className="apple-utility-grid-4">
            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <MonitorIcon size={20} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                Windows & Ubuntu
              </h3>
              <p
                className="apple-body"
                style={{
                  margin: 0,
                  color: "var(--apple-ink-muted-80)",
                  fontSize: "15px",
                }}
              >
                Cross-platform psutil collector for Windows and Ubuntu Linux
                reporting CPU, memory, and per-volume disk usage.
              </p>
            </div>

            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <ServerIcon size={20} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                FastAPI & SQLAlchemy
              </h3>
              <p
                className="apple-body"
                style={{
                  margin: 0,
                  color: "var(--apple-ink-muted-80)",
                  fontSize: "15px",
                }}
              >
                Strict Pydantic v2 validation, Alembic migrations, and support
                for SQLite or PostgreSQL.
              </p>
            </div>

            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <ActivityIcon size={20} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                Bounded Backoff
              </h3>
              <p
                className="apple-body"
                style={{
                  margin: 0,
                  color: "var(--apple-ink-muted-80)",
                  fontSize: "15px",
                }}
              >
                Exponential backoff with jitter and explicit HTTP timeouts
                prevents synchronized retry storms on campus networks.
              </p>
            </div>

            <div className="apple-utility-card">
              <div className="apple-card-icon">
                <CheckCircleIcon size={20} />
              </div>
              <h3 className="apple-body-strong" style={{ margin: "0 0 8px 0" }}>
                Role-Based Access
              </h3>
              <p
                className="apple-body"
                style={{
                  margin: 0,
                  color: "var(--apple-ink-muted-80)",
                  fontSize: "15px",
                }}
              >
                Admins, Lab Technicians, and Student Monitors with secure HttpOnly
                session cookies and full audit logs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Footer (Parchment #f5f5f7, 64px padding, dense links) */}
      <footer className="apple-footer">
        <div className="apple-footer-inner">
          <div className="apple-footer-grid">
            <div className="apple-footer-col">
              <h4>Operations Console</h4>
              <ul>
                <li>
                  <Link href="/dashboard" className="apple-dense-link">
                    Fleet Dashboard
                  </Link>
                </li>
                <li>
                  <Link href="/devices" className="apple-dense-link">
                    Workstation Inventory
                  </Link>
                </li>
                <li>
                  <Link href="/alerts" className="apple-dense-link">
                    Active Alerts
                  </Link>
                </li>
                <li>
                  <Link href="/incidents" className="apple-dense-link">
                    Incident Command
                  </Link>
                </li>
                <li>
                  <Link href="/reports" className="apple-dense-link">
                    Fleet Reports
                  </Link>
                </li>
              </ul>
            </div>

            <div className="apple-footer-col">
              <h4>Security & Trust</h4>
              <ul>
                <li>
                  <a href="#privacy" className="apple-dense-link">
                    Privacy Guarantee
                  </a>
                </li>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    SHA-256 Token Protocol
                  </a>
                </li>
                <li>
                  <a href="#alerts" className="apple-dense-link">
                    Alert & Incident Model
                  </a>
                </li>
                <li>
                  <Link href="/admin" className="apple-dense-link">
                    Audit Log Viewer
                  </Link>
                </li>
              </ul>
            </div>

            <div className="apple-footer-col">
              <h4>Deployment</h4>
              <ul>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    Agent & API Specs
                  </a>
                </li>
                <li>
                  <Link href="/health" className="apple-dense-link">
                    API Health & Liveness
                  </Link>
                </li>
                <li>
                  <Link href="/alert-rules" className="apple-dense-link">
                    Alert Rule Configuration
                  </Link>
                </li>
              </ul>
            </div>

            <div className="apple-footer-col">
              <h4>University Lab Ops</h4>
              <ul>
                <li>
                  <a href="#overview" className="apple-dense-link">
                    Lab Management Guide
                  </a>
                </li>
                <li>
                  <Link href="/login" className="apple-dense-link">
                    Technician Sign In
                  </Link>
                </li>
                <li>
                  <a
                    href="https://github.com/IamNishant51/LabGuard"
                    target="_blank"
                    rel="noreferrer"
                    className="apple-dense-link"
                  >
                    GitHub Repository
                  </a>
                </li>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    System Architecture
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="apple-footer-legal">
            <div className="apple-fine-print">
              Copyright © 2026 LabGuard Systems. All rights reserved. Collegiate
              Computer Lab Fleet Intelligence Platform.
            </div>
            <div className="apple-fine-print">
              Privacy Notice: LabGuard monitors workstation hardware health metrics
              (CPU, memory, disk, network availability) solely for lab uptime and
              maintenance. Keystroke logging, screen viewing, personal file
              collection, and student identity surveillance are strictly excluded by
              design.
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
