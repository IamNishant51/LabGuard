import type { Metadata } from "next";
import TopBar from "../components/TopBar";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "LabGuard • Collegiate Lab Operations",
    template: "%s • LabGuard",
  },
  description: "Collegiate computer lab and workstation fleet monitoring console.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <TopBar />
        <main id="content" tabIndex={-1}>{children}</main>
      </body>
    </html>
  );
}
