"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApiError, api } from "../../lib/api";
import { MonitorIcon } from "../../components/Icons";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setServerError("");
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setFieldError("Enter your password.");
      return;
    }
    setFieldError("");
    setBusy(true);
    try {
      await api.login(cleanEmail, password);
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
      const target = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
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
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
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
