"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApiError, api } from "../../lib/api";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/devices";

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
      // HttpOnly cookie managed by the API.
      setPassword("");
      const target = next.startsWith("/") && !next.startsWith("//") ? next : "/devices";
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
    <>
      <h1>Log in</h1>
      <p className="page-sub">Use your LabGuard staff account to open the device console.</p>
      <form onSubmit={onSubmit} className="form-narrow" noValidate={false}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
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
        <div style={{ marginTop: 16 }}>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </button>
        </div>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <LoginForm />
    </Suspense>
  );
}
