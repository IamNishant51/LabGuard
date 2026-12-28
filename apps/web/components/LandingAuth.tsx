"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MenuIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { api, type UserOut } from "../lib/api";
import { Logo } from "./Logo";
import { ThemeToggle } from "./Theme";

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

/** Main page action: "Open Console" when signed in, otherwise "Sign In". */
export function LandingHeroAuth({ compact = false }: { compact?: boolean }) {
  const { isLoggedIn, loaded } = useAuthStatus();
  const signedIn = loaded && isLoggedIn;

  return (
    <Button asChild size={compact ? "sm" : "default"}>
      <Link href={signedIn ? "/dashboard" : "/login"}>{signedIn ? "Open Console" : "Sign In"}</Link>
    </Button>
  );
}

/** Nav action plus the small-screen menu. */
export function LandingNavAuth({ links }: { links: [label: string, href: string][] }) {
  return (
    <div className="lp-nav-actions">
      <ThemeToggle />
      <LandingHeroAuth compact />
      <Sheet>
        <SheetTrigger className="lp-menu-button" aria-label="Menu">
          <MenuIcon size={22} />
        </SheetTrigger>
        <SheetContent side="top" className="lp-portal lp-menu" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>
              <Logo />
            </SheetTitle>
          </SheetHeader>
          <nav aria-label="Page sections">
            {links.map(([label, href]) => (
              <SheetClose asChild key={href}>
                <Link href={href}>{label}</Link>
              </SheetClose>
            ))}
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}
