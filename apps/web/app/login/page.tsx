"use client";

import "./login.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Field, Notice } from "../../components/Kit";
import { Logo } from "../../components/Logo";
import { ThemeToggle } from "../../components/Theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "../../lib/api";
import { DEMO, DEMO_ACCOUNTS as HOSTED_DEMO_ACCOUNTS } from "../../lib/demo-api";

const SHOW_DEMO_ACCOUNTS =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_DEMO_MODE === "1";
const DEMO_ACCOUNTS = DEMO
  ? HOSTED_DEMO_ACCOUNTS
  : SHOW_DEMO_ACCOUNTS
  ? [
      {
        role: "Admin",
        email: process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL ?? "",
        password: process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD ?? "",
      },
      {
        role: "Staff",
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(rawEmail: string, rawPassword: string) {
    setError("");
    const cleanEmail = rawEmail.trim();
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!rawPassword) {
      setError("Enter your password.");
      return;
    }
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
        setError(
          "Signed in, but the browser dropped the session cookie. The API must use the same hostname as this page (only the port may differ)."
        );
        return;
      }
      setPassword("");
      const target = /^\/(?![/\\])/.test(next) ? next : "/dashboard";
      router.replace(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    await signIn(email, password);
  }

  // Each finished field switches on a row of PCs; signing in switches on the rest.
  const rowsOn = busy ? 3 : Number(/^\S+@\S+\.\S+$/.test(email.trim())) + Number(password !== "");

  return (
    <div className="si">
      <div className="si-side">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-md" aria-label="LabGuard home">
            <Logo />
          </Link>
          <ThemeToggle className="-mr-2" />
        </header>

        <form onSubmit={onSubmit} className="si-form">
          <div>
            <h1>Sign in to your lab</h1>
            <p className="mt-3 text-[15px] text-muted-foreground">For lab staff. Your admin creates accounts.</p>
          </div>
          {error && (
            <div className="error-text -mb-6">
              <Notice tone="bad">{error}</Notice>
            </div>
          )}
          <Field id="email" label="Email">
            <Input
              id="email"
              type="email"
              autoComplete="username"
              className="h-12! text-base!"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Field id="password" label="Password">
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="h-12! pr-12 text-base!"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-[10px] text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
          </Field>
          <Button type="submit" className="h-12! w-full text-base" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          {DEMO_ACCOUNTS.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-5">
              <p className="text-muted-foreground">Just looking?</p>
              <div className="flex gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <Button
                    key={account.email}
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                      void signIn(account.email, account.password);
                    }}
                  >
                    {account.role} demo
                  </Button>
                ))}
              </div>
            </div>
          )}
        </form>

        <p className="text-muted-foreground">
          New lab?{" "}
          <Link href="/setup" className="link">
            Read the setup guide
          </Link>
        </p>
      </div>

      {/* The lab after hours. It is evening here in both themes. */}
      <div className="si-lab dark">
        <p>Hardware numbers only. Never screens, keystrokes or files.</p>
        <div className="si-rows" aria-hidden="true">
          {ROWS.map((seats, row) => (
            <div key={row} className="si-row" data-on={row < rowsOn || undefined}>
              {seats.map((bars, seat) => (
                <div key={seat} style={{ "--seat": seat } as React.CSSProperties}>
                  <span className="screen">
                    {bars.map((width, i) => (
                      <i key={i} style={{ width: `${width}%` }} />
                    ))}
                  </span>
                  <div className="stand" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Three rows of PCs, back to front. The numbers are bar widths, not readings. */
const ROWS = [
  [[34, 62, 48], [58, 40, 70], [26, 74, 44], [46, 52, 80], [66, 36, 58]],
  [[52, 44, 72], [30, 66, 40], [62, 58, 50], [40, 78, 34]],
  [[44, 70, 56], [68, 38, 62], [36, 60, 46]],
];

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
