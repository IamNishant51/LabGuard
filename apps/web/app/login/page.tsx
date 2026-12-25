"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApiError, api } from "../../lib/api";
import { EyeIcon, EyeOffIcon, MonitorIcon } from "../../components/Icons";

const SHOW_DEMO_ACCOUNTS =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_DEMO_MODE === "1";
const DEMO_ACCOUNTS = SHOW_DEMO_ACCOUNTS
  ? [
      {
        role: "Global Admin",
        email: process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL ?? "",
        password: process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD ?? "",
      },
      {
        role: "Lab Staff",
        email: process.env.NEXT_PUBLIC_DEMO_STAFF_EMAIL ?? "",
        password: process.env.NEXT_PUBLIC_DEMO_STAFF_PASSWORD ?? "",
      },
    ].filter((account) => account.email !== "" && account.password !== "")
  : [];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 1500);
    } catch {
      setServerError("Clipboard unavailable; copy the credential text manually.");
    }
  }

  async function signIn(rawEmail: string, rawPassword: string) {
    setServerError("");
    const cleanEmail = rawEmail.trim();
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    if (!rawPassword) {
      setFieldError("Enter your password.");
      return;
    }
    setFieldError("");
    setBusy(true);
    try {
      await api.login(cleanEmail, rawPassword);
      // Password is never stored or logged; the session lives in an
      // HttpOnly cookie managed by the API. A 200 without a usable cookie
      // means the API sits on another hostname (SameSite=Lax drops it) —
      // say so instead of bouncing back to this form.
      try {
        await api.me();
      } catch {
        setServerError(
          "Signed in, but the browser dropped the session cookie. The API must use the same hostname as this page (only the port may differ)."
        );
        return;
      }
      setPassword("");
      const target = /^\/(?![/\\])/.test(next) ? next : "/dashboard";
      router.replace(target);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 429)) {
        setServerError(err.message);
      } else {
        setServerError(err instanceof Error ? err.message : "Login failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    await signIn(email, password);
  }

  return (
    <div className="login-wrap fade-in">
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <span className="crest-badge" style={{ width: "40px", height: "40px", marginBottom: "10px", borderRadius: "8px" }} aria-hidden="true">
          <MonitorIcon size={20} />
        </span>
        <h1 style={{ justifyContent: "center" }}>Lab Operations Sign-In</h1>
        <p className="page-sub" style={{ margin: "0 auto" }}>
          Campus workstation fleet monitoring console. Authorized staff credentials required.
        </p>
      </div>

      <form onSubmit={onSubmit} className="form-narrow stack" noValidate={false}>
        <div className="field">
          <label htmlFor="email">Campus Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="instructor@college.example"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ width: "100%", paddingRight: "42px" }}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              title={showPassword ? "Hide password" : "Show password"}
              style={{
                position: "absolute",
                right: "6px",
                background: "transparent",
                border: "none",
                padding: "4px 6px",
                minHeight: "28px",
                color: "var(--muted)",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
            </button>
          </div>
        </div>
        {fieldError && (
          <p className="error-text" role="alert">
            {fieldError}
          </p>
        )}
        {serverError && (
          <p className="error-text" role="alert">
            {serverError}
          </p>
        )}
        <div style={{ marginTop: "8px" }}>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? (
              <>
                <span className="spin">↻</span> Authenticating…
              </>
            ) : (
              "Sign In to Console"
            )}
          </button>
        </div>

        <p className="campus-notice">
          LabGuard strictly logs hardware health and presence. Personal files, screens, and keystrokes are never monitored.
        </p>
      </form>

      {SHOW_DEMO_ACCOUNTS && DEMO_ACCOUNTS.length > 0 && (
        <div className="panel" style={{ marginTop: "16px" }}>
        <h2 className="mt0" style={{ fontSize: "14px", marginBottom: "6px" }}>
          Demo Test Credentials (Local Testing Only)
        </h2>
        <p className="muted" style={{ fontSize: "12px", marginTop: 0, marginBottom: "10px" }}>
          Pre-seeded accounts from <code>seed_demo.py</code>. Do not leave default passwords active in production.
        </p>
        <div className="stack" style={{ gap: "10px" }}>
          {DEMO_ACCOUNTS.map((acct) => (
            <div
              key={acct.email}
              style={{
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: "10px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <strong style={{ fontSize: "13px" }}>{acct.role}</strong>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ghost"
                    disabled={busy}
                    onClick={() => {
                      setEmail(acct.email);
                      setPassword(acct.password);
                      setFieldError("");
                      setServerError("");
                    }}
                  >
                    Fill form
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => {
                      setEmail(acct.email);
                      setPassword(acct.password);
                      void signIn(acct.email, acct.password);
                    }}
                  >
                    {busy ? "Signing in…" : "Sign in"}
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "12.5px" }}>
                <code className="mono">{acct.email}</code>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void copyText(`${acct.email}-email`, acct.email)}
                >
                  {copiedKey === `${acct.email}-email` ? "Copied email" : "Copy email"}
                </button>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "12.5px" }}>
                <code className="mono">{acct.password}</code>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void copyText(`${acct.email}-pass`, acct.password)}
                >
                  {copiedKey === `${acct.email}-pass` ? "Copied password" : "Copy password"}
                </button>
              </div>
            </div>
          ))}
        </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <LoginForm />
    </Suspense>
  );
}
