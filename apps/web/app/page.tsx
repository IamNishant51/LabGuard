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
      {/* 1. Global Navigation Bar (Pure Black #000000, 44px) */}
      <header className="apple-global-nav" aria-label="Global">
        <div className="apple-global-nav-inner">
          <Link href="/" className="apple-global-nav-brand">
            <MonitorIcon size={16} />
            <span>LabGuard</span>
          </Link>
          <nav aria-label="Global links">
            <ul className="apple-global-nav-links">
              <li>
                <a href="#overview" className="apple-global-nav-link">
                  Overview
                </a>
              </li>
              <li>
                <a href="#telemetry" className="apple-global-nav-link">
                  Telemetry
                </a>
              </li>
              <li>
                <a href="#privacy" className="apple-global-nav-link">
                  Privacy
                </a>
              </li>
              <li>
                <a href="#alerts" className="apple-global-nav-link">
                  Alerts
                </a>
              </li>
              <li>
                <a href="#specs" className="apple-global-nav-link">
                  Specs
                </a>
              </li>
              <li>
                <Link href="/dashboard" className="apple-global-nav-link">
                  Console
                </Link>
              </li>
            </ul>
          </nav>
          <Link href="/login" className="apple-btn-dark-utility">
            Sign In
          </Link>
        </div>
      </header>

      {/* 2. Frosted Sub-Navigation (Frosted Parchment #f5f5f7 @ 80%, 52px) */}
      <div className="apple-sub-nav" aria-label="Product Navigation">
        <div className="apple-sub-nav-inner">
          <a href="#overview" className="apple-sub-nav-title">
            LabGuard
          </a>
          <div className="apple-sub-nav-actions">
            <a href="#telemetry" className="apple-sub-nav-link">
              Telemetry
            </a>
            <a href="#privacy" className="apple-sub-nav-link">
              Privacy Guarantee
            </a>
            <a href="#specs" className="apple-sub-nav-link">
              Specifications
            </a>
            <Link
              href="/dashboard"
              className="apple-btn-primary apple-btn-primary-compact"
            >
              Open Console
            </Link>
          </div>
        </div>
      </div>

      {/* 3. Hero Tile (Canvas Pure White #ffffff) */}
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

          {/* Museum Product Frame with the signature Apple Product Shadow */}
          <div className="apple-product-frame apple-product-shadow">
            {/* Window Chrome */}
            <div
              style={{
                background: "#f5f5f7",
                padding: "12px 18px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  style={{
                    width: "11px",
                    height: "11px",
                    borderRadius: "50%",
                    backgroundColor: "#ff5f56",
                    display: "inline-block",
                  }}
                />
                <span
                  style={{
                    width: "11px",
                    height: "11px",
                    borderRadius: "50%",
                    backgroundColor: "#ffbd2e",
                    display: "inline-block",
                  }}
                />
                <span
                  style={{
                    width: "11px",
                    height: "11px",
                    borderRadius: "50%",
                    backgroundColor: "#27c93f",
                    display: "inline-block",
                  }}
                />
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#64748b",
                    marginLeft: "12px",
                  }}
                >
                  labguard.campus.internal • Fleet Command
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#15803d",
                    backgroundColor: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    padding: "3px 10px",
                    borderRadius: "9999px",
                  }}
                >
                  <span
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "50%",
                      backgroundColor: "#16a34a",
                    }}
                  />
                  Live Telemetry
                </span>
              </div>
            </div>

            {/* Mock Dashboard Body */}
            <div style={{ padding: "24px", background: "#ffffff" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "16px",
                  marginBottom: "20px",
                }}
              >
                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#f8fafc",
                  }}
                >
                  <div
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                    }}
                  >
                    Turing Lab 101
                  </div>
                  <div
                    style={{
                      fontSize: "26px",
                      fontWeight: 600,
                      color: "#0f172a",
                      marginTop: "4px",
                    }}
                  >
                    32 / 32
                  </div>
                  <div
                    style={{
                      fontSize: "13px",
                      color: "#16a34a",
                      fontWeight: 500,
                      marginTop: "2px",
                    }}
                  >
                    100% Reporting • 0 Critical
                  </div>
                </div>

                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#f8fafc",
                  }}
                >
                  <div
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                    }}
                  >
                    Ada Lovelace Hall 204
                  </div>
                  <div
                    style={{
                      fontSize: "26px",
                      fontWeight: 600,
                      color: "#0f172a",
                      marginTop: "4px",
                    }}
                  >
                    24 / 24
                  </div>
                  <div
                    style={{
                      fontSize: "13px",
                      color: "#16a34a",
                      fontWeight: 500,
                      marginTop: "2px",
                    }}
                  >
                    All Workstations Healthy
                  </div>
                </div>

                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#f8fafc",
                  }}
                >
                  <div
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                    }}
                  >
                    Privacy Shield
                  </div>
                  <div
                    style={{
                      fontSize: "26px",
                      fontWeight: 600,
                      color: "#0066cc",
                      marginTop: "4px",
                    }}
                  >
                    Active
                  </div>
                  <div
                    style={{
                      fontSize: "13px",
                      color: "#64748b",
                      marginTop: "2px",
                    }}
                  >
                    Zero Keystrokes / Screens
                  </div>
                </div>
              </div>

              {/* Workstations Sample Row */}
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    background: "#f1f5f9",
                    padding: "10px 16px",
                    display: "grid",
                    gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#475569",
                  }}
                >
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
                  <div
                    key={idx}
                    style={{
                      padding: "12px 16px",
                      borderTop: idx > 0 ? "1px solid #f1f5f9" : "none",
                      display: "grid",
                      gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr",
                      fontSize: "13.5px",
                      alignItems: "center",
                      color: "#1e293b",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontFamily: "monospace" }}>
                      {row.host}
                    </span>
                    <span style={{ color: "#64748b" }}>{row.os}</span>
                    <span style={{ color: "#16a34a", fontWeight: 500 }}>
                      ● {row.pulse}
                    </span>
                    <span>
                      {row.cpu} CPU • {row.ram}
                    </span>
                    <span style={{ textAlign: "right" }}>
                      <span
                        style={{
                          backgroundColor: "#f0fdf4",
                          color: "#15803d",
                          padding: "2px 8px",
                          borderRadius: "9999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          border: "1px solid #bbf7d0",
                        }}
                      >
                        {row.status}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Tile 2 (Dark Canvas #272729) */}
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
            <div
              style={{
                background: "#18181a",
                padding: "14px 20px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <ActivityIcon size={16} />
                <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>
                  Telemetry Stream • Protocol v1.4
                </span>
              </div>
              <span
                style={{
                  fontSize: "12px",
                  color: "#2997ff",
                  fontFamily: "monospace",
                }}
              >
                Heartbeat interval: 10s ± 1s jitter
              </span>
            </div>

            <div style={{ padding: "24px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: "18px",
                }}
              >
                <div
                  style={{
                    background: "#252527",
                    borderRadius: "12px",
                    padding: "18px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "12px",
                      color: "#2997ff",
                    }}
                  >
                    <CpuIcon size={18} />
                    <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                      CPU Load Tracking
                    </span>
                  </div>
                  <div style={{ fontSize: "32px", fontWeight: 600, color: "#ffffff" }}>
                    12.4%
                  </div>
                  <p
                    style={{
                      fontSize: "14px",
                      color: "#cccccc",
                      margin: "6px 0 0 0",
                      lineHeight: "1.4",
                    }}
                  >
                    Normalized load across all active lab cores. No process command
                    lines or user names sampled.
                  </p>
                </div>

                <div
                  style={{
                    background: "#252527",
                    borderRadius: "12px",
                    padding: "18px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "12px",
                      color: "#2997ff",
                    }}
                  >
                    <ServerIcon size={18} />
                    <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                      Memory Headroom
                    </span>
                  </div>
                  <div style={{ fontSize: "32px", fontWeight: 600, color: "#ffffff" }}>
                    76.8%
                  </div>
                  <p
                    style={{
                      fontSize: "14px",
                      color: "#cccccc",
                      margin: "6px 0 0 0",
                      lineHeight: "1.4",
                    }}
                  >
                    Available RAM headroom across 56 student stations. Flags leak
                    saturation before practicals begin.
                  </p>
                </div>

                <div
                  style={{
                    background: "#252527",
                    borderRadius: "12px",
                    padding: "18px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "12px",
                      color: "#2997ff",
                    }}
                  >
                    <HardDriveIcon size={18} />
                    <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                      Disk Capacity Health
                    </span>
                  </div>
                  <div style={{ fontSize: "32px", fontWeight: 600, color: "#ffffff" }}>
                    342 GB
                  </div>
                  <p
                    style={{
                      fontSize: "14px",
                      color: "#cccccc",
                      margin: "6px 0 0 0",
                      lineHeight: "1.4",
                    }}
                  >
                    Root partition free space monitored via standard OS storage
                    APIs. Zero personal file inspection.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Tile 3 (Parchment Canvas #f5f5f7) - Privacy & Security */}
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

      {/* 6. Tile 4 (Dark Canvas 2: #2a2a2c) - Alert Automation */}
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
            <div
              style={{
                background: "#202022",
                padding: "16px 22px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <AlertTriangleIcon size={18} />
                <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>
                  Automated Incident Pipeline
                </span>
              </div>
              <span
                style={{
                  fontSize: "12px",
                  color: "#2997ff",
                  padding: "4px 10px",
                  borderRadius: "9999px",
                  backgroundColor: "rgba(41, 151, 255, 0.12)",
                }}
              >
                Rule Engine Active
              </span>
            </div>

            <div style={{ padding: "24px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "16px",
                }}
              >
                <div
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#252527",
                  }}
                >
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#2997ff",
                      fontWeight: 600,
                      textTransform: "uppercase",
                    }}
                  >
                    1. Telemetry Ingestion
                  </div>
                  <div
                    style={{
                      fontSize: "15px",
                      fontWeight: 600,
                      color: "#ffffff",
                      marginTop: "6px",
                    }}
                  >
                    10s Continuous Beats
                  </div>
                  <p
                    style={{
                      fontSize: "13px",
                      color: "#cccccc",
                      marginTop: "6px",
                      lineHeight: "1.4",
                    }}
                  >
                    Bounded queue discards duplicate samples while tracking
                    latency drift.
                  </p>
                </div>

                <div
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#252527",
                  }}
                >
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#2997ff",
                      fontWeight: 600,
                      textTransform: "uppercase",
                    }}
                  >
                    2. Anomaly Evaluation
                  </div>
                  <div
                    style={{
                      fontSize: "15px",
                      fontWeight: 600,
                      color: "#ffffff",
                      marginTop: "6px",
                    }}
                  >
                    Custom Rule Windows
                  </div>
                  <p
                    style={{
                      fontSize: "13px",
                      color: "#cccccc",
                      marginTop: "6px",
                      lineHeight: "1.4",
                    }}
                  >
                    Calculates moving averages to prevent transient false
                    alarms.
                  </p>
                </div>

                <div
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: "10px",
                    padding: "16px",
                    background: "#252527",
                  }}
                >
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#2997ff",
                      fontWeight: 600,
                      textTransform: "uppercase",
                    }}
                  >
                    3. Technician Resolution
                  </div>
                  <div
                    style={{
                      fontSize: "15px",
                      fontWeight: 600,
                      color: "#ffffff",
                      marginTop: "6px",
                    }}
                  >
                    One-Click Triage
                  </div>
                  <p
                    style={{
                      fontSize: "13px",
                      color: "#cccccc",
                      marginTop: "6px",
                      lineHeight: "1.4",
                    }}
                  >
                    Acknowledge alerts and link to university incident tickets
                    seamlessly.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Tile 5 (Pure White Canvas #ffffff) - Engineering & Specs */}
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

      {/* 8. Footer (Parchment #f5f5f7, 64px padding, dense links) */}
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
