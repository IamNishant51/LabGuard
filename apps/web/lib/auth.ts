"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api, type UserOut } from "./api";

type AuthSnapshot = { user: UserOut | null; error: unknown | null };

let authSnapshot: (AuthSnapshot & { checkedAt: number }) | null = null;
let authRequest: Promise<AuthSnapshot> | null = null;
const AUTH_CACHE_MS = 15_000;

export function invalidateAuthSnapshot(): void {
  authSnapshot = null;
}

export async function getAuthSnapshot(): Promise<AuthSnapshot> {
  if (authSnapshot !== null && Date.now() - authSnapshot.checkedAt < AUTH_CACHE_MS) {
    return authSnapshot;
  }
  if (authRequest !== null) return authRequest;
  authRequest = api
    .me()
    .then((user) => ({ user, error: null }))
    .catch((err: unknown) => {
      if (err instanceof ApiError && err.unauthenticated) return { user: null, error: null };
      return { user: null, error: err };
    })
    .then((snapshot) => {
      // Only a signed-in answer is cached. Caching "signed out" would bounce
      // someone who signs in within the next 15 seconds back to the login page.
      authSnapshot = snapshot.user !== null ? { ...snapshot, checkedAt: Date.now() } : null;
      return snapshot;
    })
    .finally(() => {
      authRequest = null;
    });
  return authRequest;
}

export type Auth = {
  user: UserOut | null;
  state: "loading" | "ok" | "denied" | "error";
  message: string;
};

export function useRequireAuth(): Auth {
  const router = useRouter();
  const [auth, setAuth] = useState<Auth>({ user: null, state: "loading", message: "" });

  useEffect(() => {
    let active = true;
    void getAuthSnapshot().then(({ user, error }) => {
      if (!active) return;
      if (error !== null) {
        setAuth({
          user: null,
          state: "error",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      } else {
        setAuth({ user, state: user === null ? "denied" : "ok", message: "" });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (auth.state === "denied")
      router.replace("/login?next=" + encodeURIComponent(window.location.pathname));
  }, [auth.state, router]);

  return auth;
}
