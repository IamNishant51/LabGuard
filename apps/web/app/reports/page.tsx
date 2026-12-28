"use client";

import { useEffect, useState } from "react";
import { DownloadIcon } from "lucide-react";
import { AuthPending, Choice, PageHeader, byHost, byLabel, byName } from "../../components/Kit";
import { Button } from "@/components/ui/button";
import { api, type DeviceOut, type LabOut } from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { SEVERITY_LABEL, STATE_LABEL } from "../../lib/lifecycle";

const COLUMNS = [
  "Incident ID",
  "Lab",
  "Title",
  "Description",
  "Severity",
  "State",
  "Alert count",
  "Times",
  "How it was fixed",
];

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

  if (auth.state !== "ok") return <AuthPending auth={auth} />;

  const href = api.incidentCsvUrl({
    lab_id: labId || undefined,
    device_id: deviceId || undefined,
    state: stateFilter || undefined,
    severity: severityFilter || undefined,
  });

  return (
    <>
      <PageHeader title="Reports" sub="Download incidents as a CSV file for Excel or Google Sheets." />

      <div className="mb-6 flex flex-wrap gap-2">
        <Choice
          id="lab"
          label="Lab"
          filter
          value={labId}
          onChange={(value) => {
            setLabId(value);
            setDeviceId("");
          }}
          options={[["", "All labs"], ...byName(labs)]}
        />
        <Choice
          id="device"
          label="Computer"
          filter
          value={deviceId}
          onChange={setDeviceId}
          options={[["", "All computers"], ...byHost(devices)]}
        />
        <Choice
          id="report-state"
          label="State"
          filter
          value={stateFilter}
          onChange={setStateFilter}
          options={[["", "All states"], ...byLabel(STATE_LABEL)]}
        />
        <Choice
          id="report-severity"
          label="Severity"
          filter
          value={severityFilter}
          onChange={setSeverityFilter}
          options={[["", "All severities"], ...byLabel(SEVERITY_LABEL)]}
        />
      </div>

      <div className="rounded-2xl bg-secondary px-6 py-8 sm:px-10 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <p className="text-[28px] font-semibold tracking-[-0.03em]" role="status">
            {matching === null ? "Incidents" : `${matching} incident${matching === 1 ? "" : "s"}`}{" "}
            <span className="font-normal text-muted-foreground">in this file</span>
          </p>
          <Button asChild>
            <a href={href} download="incidents.csv">
              <DownloadIcon aria-hidden="true" />
              Download CSV
            </a>
          </Button>
        </div>
        <p className="mt-8 mb-2 text-muted-foreground">Columns</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {COLUMNS.map((column) => (
            <li key={column}>{column}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
