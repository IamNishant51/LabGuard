import Link from "next/link";
import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowUpRightIcon,
  BuildingIcon,
  CheckCircleIcon,
  CpuIcon,
  HardDriveIcon,
  MonitorIcon,
  ServerIcon,
  ShieldAlertIcon,
} from "../components/Icons";

export const metadata = {
  title: "LabGuard • Collegiate Computer Lab Fleet Monitoring",
  description:
    "Enterprise-grade workstation fleet intelligence and privacy-first monitoring for university computer labs.",
};

export default function LandingPage() {
  return (
    <div className="apple-landing">
      {/* 1. Pristine Light Frosted Navigation Bar (No Black Nav) */}
      <header className="apple-frosted-nav" aria-label="Main Navigation">
        <div className="apple-frosted-nav-inner">
          <Link href="/" className="apple-nav-brand">
            <span className="apple-nav-logo" aria-hidden="true">
              <MonitorIcon size={18} />
            </span>
            <span className="apple-nav-title">LabGuard</span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="apple-desktop-nav" aria-label="Sections">
            <a href="#overview" className="apple-nav-link">
              Overview
            </a>
            <a href="#telemetry" className="apple-nav-link">
              Telemetry
            </a>
            <a href="#privacy" className="apple-nav-link">
              Privacy Guarantee
            </a>
            <a href="#alerts" className="apple-nav-link">
              Alerts
            </a>
            <a href="#specs" className="apple-nav-link">
              Specifications
            </a>
          </nav>

          {/* Nav Actions + Mobile Menu Toggle */}
          <div className="apple-nav-actions">
            <Link href="/login" className="apple-nav-signin">
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="apple-btn-primary apple-btn-primary-compact"
            >
              Open Console
            </Link>

            {/* Mobile Hamburger Drawer using native semantic details/summary */}
            <details className="apple-mobile-menu">
              <summary
                className="apple-mobile-menu-trigger"
                aria-label="Toggle navigation menu"
              >
                <span className="apple-hamburger-bar" />
                <span className="apple-hamburger-bar" />
                <span className="apple-hamburger-bar" />
              </summary>
              <div className="apple-mobile-dropdown">
                <a href="#overview" className="apple-mobile-dropdown-link">
                  Overview
                </a>
                <a href="#telemetry" className="apple-mobile-dropdown-link">
                  Telemetry
                </a>
                <a href="#privacy" className="apple-mobile-dropdown-link">
                  Privacy Guarantee
                </a>
                <a href="#alerts" className="apple-mobile-dropdown-link">
                  Alerts
                </a>
                <a href="#specs" className="apple-mobile-dropdown-link">
                  Specifications
                </a>
                <div className="apple-mobile-dropdown-divider" />
                <Link
                  href="/login"
                  className="apple-mobile-dropdown-link"
                  style={{ fontWeight: 600 }}
                >
                  Sign In
                </Link>
                <Link
                  href="/dashboard"
                  className="apple-btn-primary"
                  style={{
                    width: "100%",
                    marginTop: "8px",
                    boxSizing: "border-box",
                  }}
                >
                  Open Console
                </Link>
              </div>
            </details>
          </div>
        </div>
      </header>

      {/* 2. Hero Tile (Canvas Pure White #ffffff) */}
      <section id="overview" className="apple-tile apple-tile-light">
        <div className="apple-tile-inner">
          <span className="apple-eyebrow apple-eyebrow-accent">
            LabGuard Fleet
          </span>
          <h1 className="apple-hero-display">Fleet clarity. Total privacy.</h1>
          <p className="apple-lead">
            The collegiate workstation intelligence system. Sub-second heartbeats
            and capacity analytics without user surveillance.
          </p>
          <div className="apple-cta-group">
            <Link href="/dashboard" className="apple-btn-primary">
              Open Console
            </Link>
            <a href="#specs" className="apple-btn-secondary-pill">
              Explore Architecture
            </a>
            <a href="#privacy" className="apple-text-link">
              Read Privacy Guarantee <span aria-hidden="true">→</span>
            </a>
          </div>

          {/* Museum Product Frame with signature Apple Product Shadow */}
          <div className="apple-product-frame apple-product-shadow">
            {/* Window Chrome */}
            <div className="apple-mock-chrome">
              <div className="apple-mock-dots-cluster">
                <span className="apple-mock-dot red" />
                <span className="apple-mock-dot yellow" />
                <span className="apple-mock-dot green" />
                <span className="apple-mock-host">
                  labguard.campus.internal • Fleet Command
                </span>
              </div>
              <div className="apple-mock-status-pill">
                <span className="apple-mock-pulse-dot" />
                Live Telemetry
              </div>
            </div>

            {/* Mock Dashboard Body */}
            <div className="apple-mock-body">
              <div className="apple-mock-stats">
                <div className="apple-mock-stat-card">
                  <div className="apple-mock-stat-label">Turing Lab 101</div>
                  <div className="apple-mock-stat-value">32 / 32</div>
                  <div className="apple-mock-stat-sub ok">
                    100% Reporting • 0 Critical
                  </div>
                </div>

                <div className="apple-mock-stat-card">
                  <div className="apple-mock-stat-label">
                    Ada Lovelace Hall 204
                  </div>
                  <div className="apple-mock-stat-value">24 / 24</div>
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
                      <span className="apple-mock-pulse-cell">
                        ● {row.pulse}
                      </span>
                      <span>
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

      {/* 3. Tile 2 (Dark Canvas #272729) */}
      <section id="telemetry" className="apple-tile apple-tile-dark-1">
        <div className="apple-tile-inner">
          <span className="apple-eyebrow apple-eyebrow-on-dark">
            Real-Time Telemetry
          </span>
          <h2 className="apple-display-lg">
            Every heartbeat. Across every campus lab.
          </h2>
          <p className="apple-lead apple-lead-muted">
            Autonomous background agents stream sub-second hardware pulses with
            under 15MB RAM footprint and zero-overhead native stdlib collectors.
          </p>
          <div className="apple-cta-group">
            <Link href="/devices" className="apple-btn-primary">
              View Workstations
            </Link>
            <a href="#specs" className="apple-text-link-on-dark">
              Inspect Agent Protocol <span aria-hidden="true">→</span>
            </a>
          </div>

          {/* Dark Showcase Frame with Product Shadow */}
          <div className="apple-product-frame-dark apple-product-shadow">
            <div className="apple-mock-chrome-dark">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <ActivityIcon size={16} />
                <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>
                  Telemetry Stream • Protocol v1.4
                </span>
              </div>
              <span className="apple-mock-freq-badge">
                Heartbeat interval: 10s ± 1s jitter
              </span>
            </div>

            <div style={{ padding: "24px" }}>
              <div className="apple-mock-telemetry-grid">
                <div className="apple-mock-telemetry-card">
                  <div className="apple-mock-telemetry-header">
                    <CpuIcon size={18} />
                    <span>CPU Load Tracking</span>
                  </div>
                  <div className="apple-mock-telemetry-val">12.4%</div>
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
                  <div className="apple-mock-telemetry-val">76.8%</div>
                  <p className="apple-mock-telemetry-desc">
                    Available RAM headroom across 56 student stations. Flags leak
                    saturation before practicals begin.
                  </p>
                </div>

                <div className="apple-mock-telemetry-card">
                  <div className="apple-mock-telemetry-header">
                    <HardDriveIcon size={18} />
                    <span>Disk Capacity Health</span>
                  </div>
                  <div className="apple-mock-telemetry-val">342 GB</div>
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
          <span className="apple-eyebrow apple-eyebrow-accent">
            Institutional Trust
          </span>
          <h2 className="apple-display-lg">
            We monitor the machine. Never the student.
          </h2>
          <p className="apple-lead">
            Collegiate computing spaces belong to students. LabGuard guarantees
            complete privacy by mathematical and architectural design.
          </p>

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
                Immutable audit logs record every configuration update, role change,
                and alert rule modification for campus oversight.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Tile 4 (Dark Canvas 2: #2a2a2c) - Alert Automation */}
      <section id="alerts" className="apple-tile apple-tile-dark-2">
        <div className="apple-tile-inner">
          <span className="apple-eyebrow apple-eyebrow-on-dark">
            Autonomous Triage
          </span>
          <h2 className="apple-display-lg">
            Alerts before students arrive for 9 AM lab.
          </h2>
          <p className="apple-lead apple-lead-muted">
            Threshold-based anomaly evaluation detects dropped heartbeats, memory
            thrashing, and disk saturation before class practicals begin.
          </p>
          <div className="apple-cta-group">
            <Link href="/alert-rules" className="apple-btn-primary">
              Configure Alert Rules
            </Link>
            <Link href="/incidents" className="apple-btn-secondary-pill-dark">
              Explore Incident Command
            </Link>
          </div>

          {/* Incident Timeline Visual Frame */}
          <div className="apple-product-frame-dark apple-product-shadow">
            <div className="apple-mock-chrome-dark">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <AlertTriangleIcon size={18} />
                <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                  Automated Incident Pipeline
                </span>
              </div>
              <span className="apple-mock-freq-badge">
                Rule Engine Active
              </span>
            </div>

            <div style={{ padding: "24px" }}>
              <div className="apple-mock-pipeline-grid">
                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    1. Telemetry Ingestion
                  </div>
                  <div className="apple-mock-pipeline-title">
                    10s Continuous Beats
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    Bounded queue discards duplicate samples while tracking
                    latency drift.
                  </p>
                </div>

                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    2. Anomaly Evaluation
                  </div>
                  <div className="apple-mock-pipeline-title">
                    Custom Rule Windows
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    Calculates moving averages to prevent transient false
                    alarms.
                  </p>
                </div>

                <div className="apple-mock-pipeline-card">
                  <div className="apple-mock-pipeline-step">
                    3. Technician Resolution
                  </div>
                  <div className="apple-mock-pipeline-title">
                    One-Click Triage
                  </div>
                  <p className="apple-mock-telemetry-desc">
                    Acknowledge alerts and link to university incident tickets
                    seamlessly.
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
          <span className="apple-eyebrow apple-eyebrow-accent">
            Engineering Specifications
          </span>
          <h2 className="apple-display-lg">
            Engineered for campus infrastructure.
          </h2>
          <p className="apple-lead">
            Standard library first. Zero runtime bloat. Rock-solid stability on
            Windows 11 and Ubuntu LTS.
          </p>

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
                Native Windows WMI/CIM and Linux /proc collector stdlib parsing.
                Under 15MB resident RAM usage.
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
                Strict Pydantic 2 schemas, sub-5ms API response latency, and
                support for SQLite or enterprise PostgreSQL.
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
                Exponential backoff with jitter and bounded memory buffering
                ensures network blips never drop telemetry.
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
                  <a href="#privacy" className="apple-dense-link">
                    Zero Surveillance Whitepaper
                  </a>
                </li>
                <li>
                  <a href="#privacy" className="apple-dense-link">
                    SHA-256 Token Protocol
                  </a>
                </li>
                <li>
                  <a href="#privacy" className="apple-dense-link">
                    FERPA Compliance Checklist
                  </a>
                </li>
                <li>
                  <Link href="/admin" className="apple-dense-link">
                    Audit Log Standards
                  </Link>
                </li>
              </ul>
            </div>

            <div className="apple-footer-col">
              <h4>Deployment</h4>
              <ul>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    Windows MSI Agent Setup
                  </a>
                </li>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    Ubuntu Systemd Service
                  </a>
                </li>
                <li>
                  <a href="#specs" className="apple-dense-link">
                    FastAPI Server Guide
                  </a>
                </li>
                <li>
                  <Link href="/health" className="apple-dense-link">
                    API Health & Liveness
                  </Link>
                </li>
                <li>
                  <Link href="/alert-rules" className="apple-dense-link">
                    Alert Rule Templates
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
