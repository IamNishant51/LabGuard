"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { flushSync } from "react-dom";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

/** shadcn/ui's theme setup: a `dark` class on <html>, following the device until someone picks. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  function toggle() {
    const swap = () => flushSync(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"));
    // The browser cross-fades the whole page (timing in globals.css); older browsers just switch.
    // This TypeScript version's DOM types do not list startViewTransition yet.
    const doc = document as Document & { startViewTransition?: (update: () => void) => unknown };
    if (doc.startViewTransition) doc.startViewTransition(swap);
    else swap();
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Switch between light and dark"
      onClick={toggle}
      className={cn("size-11 lg:size-9", className)}
    >
      <SunIcon className="size-[18px] dark:hidden" aria-hidden="true" />
      <MoonIcon className="hidden size-[18px] dark:block" aria-hidden="true" />
    </Button>
  );
}
