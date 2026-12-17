"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type UserOut } from "../lib/api";

let inflightAuth: Promise<UserOut | null> | null = null;

function fetchAuthStatusOnce(): Promise<UserOut | null> {
  if (!inflightAuth) {
    inflightAuth = api
      .me()
      .catch(() => null)
      .finally(() => {
        inflightAuth = null;
      });
  }
  return inflightAuth;
}

export function useAuthStatus() {
  const [user, setUser] = useState<UserOut | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAuthStatusOnce().then((me) => {
      if (!active) return;
      setUser(me);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return { user, isLoggedIn: Boolean(user), loaded };
}

export function LandingNavAuth() {
  const { isLoggedIn, loaded } = useAuthStatus();

  return (
    <div className="apple-nav-actions">
      {/* If logged in -> show Console; if not logged in -> show Sign In */}
      {loaded && isLoggedIn ? (
        <Link
          href="/dashboard"
          className="apple-btn-primary apple-btn-primary-compact"
        >
          Open Console
        </Link>
      ) : (
        <Link
          href="/login"
          className="apple-btn-primary apple-btn-primary-compact"
        >
          Sign In
        </Link>
      )}

      {/* Mobile Hamburger Drawer using semantic details/summary */}
      <details className="apple-mobile-menu">
        <summary
          className="apple-mobile-menu-trigger"
          aria-label="Toggle navigation menu"
        >
          <span className="apple-hamburger-bar" />
          <span className="apple-hamburger-bar" />
          <span className="apple-hamburger-bar" />
        </summary>
        <div className="apple-mobile-dropdown">
          <a href="#overview" className="apple-mobile-dropdown-link">
            Overview
          </a>
          <a href="#telemetry" className="apple-mobile-dropdown-link">
            Telemetry
          </a>
          <a href="#privacy" className="apple-mobile-dropdown-link">
            Privacy Guarantee
          </a>
          <a href="#alerts" className="apple-mobile-dropdown-link">
            Alerts
          </a>
          <a href="#specs" className="apple-mobile-dropdown-link">
            Specifications
          </a>
          <div className="apple-mobile-dropdown-divider" />
          {loaded && isLoggedIn ? (
            <Link
              href="/dashboard"
              className="apple-btn-primary"
              style={{
                width: "100%",
                marginTop: "4px",
                boxSizing: "border-box",
              }}
            >
              Open Console
            </Link>
          ) : (
            <Link
              href="/login"
              className="apple-btn-primary"
              style={{
                width: "100%",
                marginTop: "4px",
                boxSizing: "border-box",
              }}
            >
              Sign In
            </Link>
          )}
        </div>
      </details>
    </div>
  );
}

export function LandingHeroAuth() {
  const { isLoggedIn, loaded } = useAuthStatus();

  return (
    <div className="apple-cta-group apple-hero-reveal">
      {loaded && isLoggedIn ? (
        <Link href="/dashboard" className="apple-btn-primary">
          Open Console
        </Link>
      ) : (
        <Link href="/login" className="apple-btn-primary">
          Sign In to Console
        </Link>
      )}
      <a href="#specs" className="apple-btn-secondary-pill">
        Explore Architecture
      </a>
      <a href="#privacy" className="apple-text-link">
        Read Privacy Guarantee <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
