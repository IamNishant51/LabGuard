"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type UserOut } from "../lib/api";

export default function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserOut | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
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

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          LabGuard
        </Link>
        <nav aria-label="Primary">
          <Link href="/devices" aria-current={pathname?.startsWith("/devices") ? "page" : undefined}>
            Devices
          </Link>
          <Link href="/alerts" aria-current={pathname?.startsWith("/alerts") ? "page" : undefined}>
            Alerts
          </Link>
          <Link href="/alert-rules" aria-current={pathname?.startsWith("/alert-rules") ? "page" : undefined}>
            Alert rules
          </Link>
          <Link href="/incidents" aria-current={pathname?.startsWith("/incidents") ? "page" : undefined}>
            Incidents
          </Link>
          <Link href="/health" aria-current={pathname === "/health" ? "page" : undefined}>
            API health
          </Link>
        </nav>
        <div className="topbar-user">
          {loaded && user !== null && (
            <>
              <span>
                {user.display_name} ({user.role})
              </span>
              <button type="button" className="link-button" onClick={onLogout}>
                Log out
              </button>
            </>
          )}
          {loaded && user === null && pathname !== "/login" && <Link href="/login">Log in</Link>}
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
