"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type UserOut } from "../lib/api";
import { LogOutIcon } from "./Icons";

export default function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserOut | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (pathname === "/" || pathname === "/login") {
      setUser(null);
      setLoaded(true);
      return;
    }
    const controller = new AbortController();
    api
      .me(controller.signal)
      .then((me) => {
        setUser(me);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setUser(null);
        setLoaded(true);
      });
    return () => controller.abort();
  }, [pathname]);

  const onLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Session already gone server-side; still leave the console.
    }
    setUser(null);
    router.push("/login");
  }, [router]);

  const userInitials = user?.display_name
    ? user.display_name
        .split(" ")
        .map((p) => p[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "LG";

  if (pathname === "/") {
    return null;
  }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-wrap">
          <Link href={user !== null ? "/dashboard" : "/"} className="brand">
            <span className="brand-title">LabGuard</span>
          </Link>
        </div>
        <nav aria-label="Primary">
          {user !== null ? (
            <>
              <Link href="/dashboard" aria-current={pathname === "/dashboard" ? "page" : undefined}>
                Overview
              </Link>
              <Link href="/devices" aria-current={pathname?.startsWith("/devices") ? "page" : undefined}>
                Computers
              </Link>
              <Link href="/alerts" aria-current={pathname?.startsWith("/alerts") ? "page" : undefined}>
                Alerts
              </Link>
              <Link href="/incidents" aria-current={pathname?.startsWith("/incidents") ? "page" : undefined}>
                Incidents
              </Link>
              <Link href="/reports" aria-current={pathname?.startsWith("/reports") ? "page" : undefined}>
                Reports
              </Link>
              <Link href="/alert-rules" className="nav-extra" aria-current={pathname?.startsWith("/alert-rules") ? "page" : undefined}>
                Alert Rules
              </Link>
              {user.role === "admin" && (
                <Link href="/admin" className="nav-extra" aria-current={pathname?.startsWith("/admin") ? "page" : undefined}>
                  Admin
                </Link>
              )}
              <Link href="/health" className="nav-extra" aria-current={pathname === "/health" ? "page" : undefined}>
                System Check
              </Link>
              <Link href="/guide" className="nav-extra" aria-current={pathname === "/guide" ? "page" : undefined}>
                Help Guide
              </Link>
              <details className="more">
                <summary>More</summary>
                <div className="menu">
                  <Link href="/alert-rules">Alert Rules</Link>
                  {user.role === "admin" && <Link href="/admin">Admin</Link>}
                  <Link href="/health">System Check</Link>
                  <Link href="/guide">Help Guide</Link>
                </div>
              </details>
            </>
          ) : (
            <>
              <Link href="/">Home</Link>
              <Link href="/health" aria-current={pathname === "/health" ? "page" : undefined}>
                System Check
              </Link>
              <Link href="/guide" aria-current={pathname === "/guide" ? "page" : undefined}>
                Help Guide
              </Link>
            </>
          )}
        </nav>
        <div className="topbar-user">
          {loaded && user !== null && (
            <div className="user-chip">
              <span className="user-avatar" title={user.email}>{userInitials}</span>
              <span className="user-name">{user.display_name}</span>
              <span className={`role-pill ${user.role}`}>{user.role}</span>
              <button type="button" className="link-button" onClick={onLogout} title="Sign out of console">
                <LogOutIcon size={13} />
                <span>Log out</span>
              </button>
            </div>
          )}
          {loaded && user === null && pathname !== "/login" && (
            <Link href="/login" className="btn-primary" style={{ padding: "4px 12px", minHeight: "32px", fontSize: "12.5px" }}>
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function useRequireAuth() {
  const router = useRouter();
  const [user, setUser] = useState<UserOut | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "denied" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api
      .me(controller.signal)
      .then((me) => {
        setUser(me);
        setState("ok");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.unauthenticated) {
          setState("denied");
        } else {
          setState("error");
          setMessage(err instanceof Error ? err.message : "Unknown error");
        }
      });
    return () => controller.abort();
  }, [router]);

  useEffect(() => {
    if (state === "denied") router.replace("/login?next=" + encodeURIComponent(window.location.pathname));
  }, [state, router]);

  return { user, state, message };
}
