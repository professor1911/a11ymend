import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { config } from "../lib/config";
import { LogoMark } from "./logo";
import { DISCLAIMER_SHORT } from "./ui";
// Atkinson Hyperlegible (Braille Institute): designed so similar characters stay distinct
// for low-vision readers. Self-hosted from npm, so pages make no third-party requests.
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./globals.css";

export const metadata: Metadata = {
  // Same name as the navbar. Other pages add their own name first, e.g. "Privacy · a11ymend".
  title: { default: "a11ymend", template: "%s · a11ymend" },
  description: "Paste a public URL. a11ymend runs axe-core and groups the issues by how to fix them.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <div className="wrap">
          <header className="site-header">
            <a className="logo" href="/">
              <LogoMark />
              a11ymend
            </a>
            <nav aria-label="Site">
              <ul>
                <li>
                  <a className="nav-link" href="/privacy">
                    Privacy
                  </a>
                </li>
                <li>
                  <a className="nav-link" href={config.sourceUrl}>
                    GitHub
                  </a>
                </li>
              </ul>
            </nav>
          </header>
          <main id="main">{children}</main>
          <footer className="site-footer">
            <p>{DISCLAIMER_SHORT}</p>
            <p>
              MIT · <a href="/privacy">privacy</a>
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
