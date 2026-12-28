"use client";

/** Small pieces every console page shares. All controls come from components/ui (shadcn). */

import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleOffIcon,
  CircleXIcon,
  ClockIcon,
  EyeIcon,
  InfoIcon,
  OctagonAlertIcon,
  PlugIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { Auth } from "../lib/auth";
import { STATUS_LABEL, type DeviceStatus } from "../lib/status";

/* ---------- Status ---------- */

const MARKS: Record<string, { icon: LucideIcon; label: string; tone: string }> = {
  online: { icon: CircleCheckIcon, label: STATUS_LABEL.online, tone: "text-ok" },
  stale: { icon: ClockIcon, label: STATUS_LABEL.stale, tone: "text-warn" },
  offline: { icon: CircleXIcon, label: STATUS_LABEL.offline, tone: "text-bad" },
  never_seen: { icon: PlugIcon, label: STATUS_LABEL.never_seen, tone: "text-muted-foreground" },
  disabled: { icon: CircleOffIcon, label: "Disabled", tone: "text-muted-foreground" },
  enabled: { icon: CircleCheckIcon, label: "Enabled", tone: "text-ok" },
  active: { icon: CircleCheckIcon, label: "Active", tone: "text-ok" },
  deactivated: { icon: CircleOffIcon, label: "Deactivated", tone: "text-muted-foreground" },
  open: { icon: CircleAlertIcon, label: "Open", tone: "text-bad" },
  acknowledged: { icon: EyeIcon, label: "Acknowledged", tone: "text-warn" },
  resolved: { icon: CircleCheckIcon, label: "Resolved", tone: "text-ok" },
  info: { icon: InfoIcon, label: "Info", tone: "text-primary" },
  warning: { icon: TriangleAlertIcon, label: "Warning", tone: "text-warn" },
  critical: { icon: OctagonAlertIcon, label: "Critical", tone: "text-bad" },
};

/** One status, state or severity: a coloured icon beside its word, never colour alone. */
export function Mark({ kind, className }: { kind: string; className?: string }) {
  const { icon: Icon, label, tone } = MARKS[kind] ?? {
    icon: InfoIcon,
    label: kind,
    tone: "text-muted-foreground",
  };
  return (
    <span data-kind={kind} className={cn("inline-flex items-center gap-1.5 align-middle whitespace-nowrap", className)}>
      <Icon size={16} strokeWidth={2} className={cn("shrink-0", tone)} aria-hidden="true" />
      {label}
    </span>
  );
}

/** A PC's screen: bars when readings are given, otherwise one icon per status. */
export function Screen({ status, bars }: { status: DeviceStatus; bars?: number[] }) {
  return (
    <span className="screen" data-status={status} aria-hidden="true">
      {status === "online" &&
        (bars ? bars.map((value, i) => <i key={i} style={{ width: `${value}%` }} />) : <CircleCheckIcon />)}
      {status === "stale" && <ClockIcon />}
      {status === "offline" && <XIcon />}
      {status === "never_seen" && <PlugIcon />}
    </span>
  );
}

/* ---------- Page structure ---------- */

export function PageHeader({
  title,
  sub,
  back,
  children,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  back?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        {back && <p className="mb-2 text-muted-foreground">{back}</p>}
        <h1>{title}</h1>
        {sub && <div className="mt-2 max-w-[68ch] text-[15px] text-muted-foreground">{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: "info" | "bad";
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  const Icon = tone === "bad" ? CircleAlertIcon : InfoIcon;
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn(
        "mb-6 flex items-start gap-3 rounded-xl px-4 py-3",
        tone === "bad" ? "bg-[var(--bad-bg)]" : "bg-secondary"
      )}
    >
      <Icon
        size={18}
        className={cn("mt-px shrink-0", tone === "bad" ? "text-bad" : "text-primary")}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children}
      </div>
      {action}
    </div>
  );
}

/** Shown when a list or page could not be loaded, always with a way to try again. */
export function LoadError({ what, message, onRetry }: { what: string; message: string; onRetry: () => void }) {
  return (
    <Notice
      tone="bad"
      title={`Could not load ${what}.`}
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {message}
    </Notice>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-secondary px-6 py-10 sm:px-10">
      <p className="text-[17px] font-semibold tracking-[-0.02em]">{title}</p>
      {children && <div className="mt-1.5 max-w-[60ch] text-muted-foreground">{children}</div>}
    </div>
  );
}

export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="grid gap-3 pt-4" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 rounded-[10px]" />
      ))}
    </div>
  );
}

/** What a page shows while sign-in is being checked, or could not be. */
export function AuthPending({ auth }: { auth: Auth }) {
  if (auth.state === "error")
    return (
      <Notice tone="bad" title="Could not verify sign-in.">
        {auth.message}
      </Notice>
    );
  return (
    <div role="status" aria-label={auth.state === "denied" ? "Opening the sign-in page" : "Loading"}>
      <Skeleton className="h-8 w-64" />
      <RowsSkeleton />
    </div>
  );
}

/** Labelled facts about one thing. */
export function Facts({ items }: { items: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-10 gap-y-3 text-[15px] sm:grid-cols-[max-content_minmax(0,1fr)]">
      {items.map(([label, value]) => (
        <div key={label} className="sm:contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="wrap-anywhere whitespace-pre-wrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------- Forms and filters ---------- */

export function Field({
  id,
  label,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid content-start gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function SearchInput({ className, ...props }: React.ComponentProps<typeof Input> & { "aria-label": string }) {
  return (
    <div className={cn("relative w-full sm:w-64", className)}>
      <SearchIcon
        size={16}
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input type="search" className="rounded-full border-transparent bg-secondary pl-10 lg:h-9" {...props} />
    </div>
  );
}

export type Option = readonly [value: string, label: string];
// The select component reserves "" for "nothing chosen", so "All …" options need a stand-in.
const ANY = "__any__";

export function Choice({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  filter = false,
  className,
}: {
  id: string;
  /** Read by screen readers. Leave out when a visible Field label names it. */
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
  placeholder?: string;
  /** Compact look for filter rows: a filled chip that turns dark once it narrows the list. */
  filter?: boolean;
  className?: string;
}) {
  const hasAny = options.some(([v]) => v === "");
  return (
    <Select
      value={value === "" && hasAny ? ANY : value}
      onValueChange={(next) => onChange(next === ANY ? "" : next)}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        size={filter ? "sm" : "default"}
        className={cn(
          filter
            ? "max-w-60 rounded-full border-transparent bg-secondary px-4 hover:bg-muted lg:px-3.5"
            : "w-full",
          filter && value !== "" && "bg-foreground text-background hover:bg-foreground/85 [&_svg]:text-background!",
          className
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, text]) => (
          <SelectItem key={v || ANY} value={v || ANY}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const byName = (items: { id: string; name: string }[]): Option[] =>
  items.map((item) => [item.id, item.name]);
export const byHost = (items: { id: string; hostname: string }[]): Option[] =>
  items.map((item) => [item.id, item.hostname]);
export const byLabel = (labels: Record<string, string>): Option[] => Object.entries(labels);

/** Counts that also filter the list below them. */
export function CountTabs({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: { kind: string; count: number }[];
  value: string;
  onPick: (kind: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mb-5 flex flex-wrap gap-x-2 gap-y-2 sm:gap-x-3">
      {items.map(({ kind, count }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onPick(value === kind ? "" : kind)}
          className="flex h-11 items-center gap-2.5 rounded-full border border-border px-4 transition-colors hover:bg-secondary aria-pressed:border-foreground aria-pressed:bg-secondary aria-pressed:font-medium"
        >
          <Mark kind={kind} />
          <span className="font-semibold tabular-nums">{count}</span>
        </button>
      ))}
    </div>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  noun,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: string;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-4 flex items-center justify-between gap-4 text-muted-foreground">
      <span>
        {total} {noun}
        {total === 1 ? "" : "s"}
        {pages > 1 && `, page ${page} of ${pages}`}
      </span>
      {pages > 1 && (
        <span className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Next
          </Button>
        </span>
      )}
    </div>
  );
}

/* ---------- Overlays ---------- */

/** A form beside the list it changes, so the list stays in view. */
export function FormSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="gap-0 overflow-y-auto sm:max-w-[460px]"
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <SheetHeader className="px-6 pt-6 pb-0">
          <SheetTitle className="pr-10 text-[22px] tracking-[-0.025em]">{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="px-6 pt-6 pb-8">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** A button that asks first. */
export function ConfirmButton({
  title,
  description,
  confirm,
  onConfirm,
  destructive = false,
  ...button
}: {
  title: string;
  description: string;
  confirm: string;
  onConfirm: () => void;
  destructive?: boolean;
} & React.ComponentProps<typeof Button>) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="secondary" size="sm" {...button} />
      </AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="tracking-[-0.02em]">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" size="sm">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            size="sm"
            onClick={onConfirm}
          >
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
