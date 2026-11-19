"use client";

import { useEffect, useState } from "react";
import { useRequireAuth } from "../../components/TopBar";
import {
  ALERT_STATES,
  SEVERITIES,
  api,
  type DeviceOut,
  type LabOut,
} from "../../lib/api";
import { SEVERITY_LABEL, STATE_LABEL } from "../../lib/lifecycle";

export default function ReportsPage() {
  const auth = useRequireAuth();
  const [labs, setLabs] = useState<LabOut[]>([]);
  const [devices, setDevices] = useState<DeviceOut[]>([]);
  const [labId, setLabId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [matching, setMatching] = useState<number | null>(null);

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    const wanted = labId || undefined;
    Promise.all([
      api.labs(100, controller.signal),
      api.devices({ lab_id: wanted, page: 1, page_size: 100 }, controller.signal),
    ])
      .then(([labsPage, devicesPage]) => {
        if (controller.signal.aborted) return;
        setLabs(labsPage.items);
        setDevices(devicesPage.items);
      })
      .catch(() => {
        // Dropdowns are a nicety; the download link always works unfiltered.
      });
    return () => controller.abort();
  }, [auth.state, labId]);

  useEffect(() => {
    if (auth.state !== "ok") return;
    const controller = new AbortController();
    api
      .incidents(
        {
          lab_id: labId || undefined,
          device_id: deviceId || undefined,
          state: stateFilter || undefined,
          severity: severityFilter || undefined,
          page: 1,
          page_size: 1,
        },
        controller.signal
      )
      .then((page) => {
        if (!controller.signal.aborted) setMatching(page.total);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMatching(null);
      });
    return () => controller.abort();
  }, [auth.state, labId, deviceId, stateFilter, severityFilter]);

  if (auth.state === "loading") return <p>Checking sign-in…</p>;
  if (auth.state === "denied") return <p>Redirecting to login…</p>;
  if (auth.state === "error")
    return (
      <div className="box" role="alert">
        <p>Could not verify sign-in.</p>
        <p className="muted">{auth.message}</p>
      </div>
    );

  const href = api.incidentCsvUrl({
    lab_id: labId || undefined,
    device_id: deviceId || undefined,
    state: stateFilter || undefined,
    severity: severityFilter || undefined,
  });

  return (
    <div className="fade-in">
      <h1>Fleet Telemetry & Incident Reports</h1>
      <p className="page-sub">
        Export collegiate lab incident records as sanitized CSV (up to 5,000 rows).
        Automated formula guards prevent spreadsheet injection.
      </p>

      <div className="filters">
        <div className="field">
          <span>
            <label htmlFor="lab">Lab</label>
          </span>
          <select
            id="lab"
            value={labId}
            onChange={(e) => {
              setLabId(e.target.value);
              setDeviceId("");
            }}
          >
            <option value="">All labs</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span>
            <label htmlFor="device">Device</label>
          </span>
          <select id="device" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value="">All devices</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.hostname}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span>
            <label htmlFor="report-state">State</label>
          </span>
          <select
            id="report-state"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
          >
            <option value="">All states</option>
            {ALERT_STATES.map((s) => (
              <option key={s} value={s}>
                {STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span>
            <label htmlFor="report-severity">Severity</label>
          </span>
          <select
            id="report-severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="">All severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="panel">
        <p className="big-count">
          {matching === null
            ? "—"
            : `${matching} incident${matching === 1 ? "" : "s"}`}
        </p>
        <p className="muted">
          {matching === null
            ? "Choose filters, then download the export."
            : "match the current filters."}
        </p>
        <p style={{ marginTop: "16px" }}>
          <a className="btn-primary" href={href} download="incidents.csv">
            <span style={{ fontSize: "16px" }}>⤓</span> Export Incidents (CSV)
          </a>
        </p>
        <p className="muted" style={{ fontSize: "12.5px" }}>
          Authenticated via session credentials. Included fields: incident ID, lab,
          title, description, severity, status, alert count, responder timestamps, and resolution notes.
        </p>
      </div>
    </div>
  );
}
