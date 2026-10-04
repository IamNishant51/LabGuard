import type { Metadata } from "next";
import TopBar from "../components/TopBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "LabGuard",
  description: "LabGuard college lab monitoring console",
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
