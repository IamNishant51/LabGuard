import type { Metadata } from "next";
import AppShell from "../components/AppShell";
import { ThemeProvider } from "../components/Theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "LabGuard",
    template: "%s • LabGuard",
  },
  description: "See which college lab computers are working, delayed or offline.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:rounded-lg focus:bg-foreground focus:px-4 focus:py-2.5 focus:text-background"
        >
          Skip to content
        </a>
        <ThemeProvider>
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
