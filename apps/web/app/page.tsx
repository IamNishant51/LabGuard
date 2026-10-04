import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>LabGuard</h1>
      <p className="muted">
        College lab monitoring console. Sign in to see device status and
        metric history for the labs your account may access.
      </p>
      <div className="status-box">
        <p>
          <Link href="/devices">Open the device console</Link>
        </p>
        <p className="muted">
          API status: <Link href="/health">view live API health</Link>. If the
          API is not running, pages report that instead of showing data.
        </p>
      </div>
    </>
  );
}
