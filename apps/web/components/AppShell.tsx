"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ActivityIcon,
  BellIcon,
  BookOpenIcon,
  CableIcon,
  ChevronsUpDownIcon,
  ClipboardListIcon,
  DownloadIcon,
  LayoutGridIcon,
  LogOutIcon,
  MenuIcon,
  MonitorIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { api, type UserOut } from "../lib/api";
import { DEMO } from "../lib/demo-api";
import { Logo } from "./Logo";
import { ThemeToggle } from "./Theme";
import { getAuthSnapshot, invalidateAuthSnapshot } from "../lib/auth";

type NavItem = { href: string; label: string; icon: LucideIcon; admin?: boolean };

const NAV: { name: string; items: NavItem[] }[] = [
  {
    name: "Monitor",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutGridIcon },
      { href: "/devices", label: "Computers", icon: MonitorIcon },
      { href: "/alerts", label: "Alerts", icon: BellIcon },
      { href: "/incidents", label: "Incidents", icon: ClipboardListIcon },
    ],
  },
  {
    name: "Manage",
    items: [
      { href: "/alert-rules", label: "Alert rules", icon: SlidersHorizontalIcon },
      { href: "/reports", label: "Reports", icon: DownloadIcon },
      { href: "/admin", label: "Admin", icon: UsersIcon, admin: true },
    ],
  },
  {
    name: "Help",
    items: [
      { href: "/setup", label: "Setup guide", icon: CableIcon },
      { href: "/guide", label: "Help guide", icon: BookOpenIcon },
      { href: "/health", label: "System check", icon: ActivityIcon },
    ],
  },
];

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Menu({ user, pathname, onPick }: { user: UserOut | null; pathname: string; onPick?: () => void }) {
  return (
    <nav aria-label="Primary" className="grid gap-5">
      {NAV.map(({ name, items }) => (
        <ul key={name} aria-label={name} className="grid gap-0.5">
          {items
            .filter((item) => !item.admin || user?.role === "admin")
            .map(({ href, label, icon: Icon }) => {
              const current = isCurrent(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onPick}
                    aria-current={current ? "page" : undefined}
                    className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] text-[var(--ink-soft)] transition-colors hover:bg-foreground/5 aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-[0_1px_2px_rgb(0_0_0/0.08)] lg:h-9 lg:text-sm"
                  >
                    <Icon
                      size={17}
                      strokeWidth={1.75}
                      className={current ? "text-primary" : undefined}
                      aria-hidden="true"
                    />
                    {label}
                  </Link>
                </li>
              );
            })}
        </ul>
      ))}
    </nav>
  );
}

function Account({ user, onLogout }: { user: UserOut; onLogout: () => void }) {
  const initials = user.display_name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account: ${user.display_name}`}
        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-foreground/5 data-[state=open]:bg-foreground/5"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-xs font-medium text-background">
          {initials}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-medium">{user.display_name}</span>
          <span className="block text-[13px] text-muted-foreground capitalize">{user.role}</span>
        </span>
        <ChevronsUpDownIcon size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="z-[120] w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout} className="h-10 lg:h-9">
          <LogOutIcon aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const Brand = ({ href }: { href: string }) => (
  <Link href={href} className="rounded-md">
    <Logo />
  </Link>
);

/** Frame around every page: side menu when signed in, a plain bar when signed out. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [user, setUser] = useState<UserOut | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const bare = pathname === "/" || pathname === "/login";
  const isPublic = pathname === "/setup" || pathname === "/guide" || pathname === "/health";

  useEffect(() => {
    if (bare) {
      setUser(null);
      return;
    }
    let active = true;
    void getAuthSnapshot().then((snapshot) => {
      if (!active) return;
      setUser(snapshot.user);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [pathname, bare]);

  async function logOut() {
    try {
      await api.logout();
    } catch {
      // Session already gone server-side; still leave the console.
    }
    invalidateAuthSnapshot();
    setUser(null);
    router.push("/login");
  }

  if (bare) {
    return (
      <main id="content" tabIndex={-1} className="outline-none">
        {children}
      </main>
    );
  }

  if (isPublic && user === null) {
    return (
      <>
        <header className="flex h-16 items-center justify-between gap-4 border-b px-5 sm:px-10">
          <Brand href="/" />
          <nav aria-label="Primary" className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <Link href="/setup">Setup guide</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <Link href="/guide">Help guide</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <Link href="/health">System check</Link>
            </Button>
            <ThemeToggle />
            {loaded && (
              <Button asChild size="sm">
                <Link href="/login">Sign in</Link>
              </Button>
            )}
          </nav>
        </header>
        <main
          id="content"
          tabIndex={-1}
          className={cn(
            "mx-auto px-5 py-10 outline-none sm:px-10",
            pathname === "/setup" ? "max-w-6xl" : "max-w-3xl"
          )}
        >
          {children}
        </main>
      </>
    );
  }

  return (
    <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-svh flex-col gap-6 overflow-y-auto bg-[var(--parchment)] p-3 dark:border-r lg:flex">
        <div className="flex items-center justify-between pt-1.5 pl-3">
          <Brand href="/dashboard" />
          <ThemeToggle />
        </div>
        <Menu user={user} pathname={pathname} />
        <div className="mt-auto">{user !== null && <Account user={user} onLogout={() => void logOut()} />}</div>
      </aside>

      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-[var(--parchment)] px-4 lg:hidden dark:border-b">
        <Brand href="/dashboard" />
        <div className="flex items-center">
          <ThemeToggle />
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger aria-label="Menu" className="-mr-2 grid size-11 place-items-center">
              <MenuIcon size={22} />
            </SheetTrigger>
            <SheetContent side="left" className="gap-3 bg-[var(--parchment)] p-3" aria-describedby={undefined}>
              <SheetHeader className="px-3 pt-2 pb-1">
                <SheetTitle>
                  <Logo />
                </SheetTitle>
              </SheetHeader>
              <Menu user={user} pathname={pathname} onPick={() => setMenuOpen(false)} />
              <div className="mt-auto">
                {user !== null && <Account user={user} onLogout={() => void logOut()} />}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </header>

      <main
        id="content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1320px] min-w-0 px-4 pt-6 pb-16 outline-none sm:px-8 lg:px-12 lg:pt-10"
      >
        {DEMO && (
          <p className="mb-6 text-[13px] text-muted-foreground">
            Live demo with made-up data. Your changes stay in this browser tab.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
