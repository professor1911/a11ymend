import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DISCLAIMER_SHORT, Rule } from "./ui";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "a11ymend web", template: "%s · a11ymend web" },
  description: "scan one public web page for accessibility issues with axe-core. helps find and fix issues.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          skip to content
        </a>
        <header>
          <nav aria-label="site" className="site-nav">
            <a className="home" href="/">
              a11ymend
            </a>
            <a href="/privacy">privacy</a>
            <a href="https://github.com/professor1911/a11ymend">source</a>
          </nav>
        </header>
        <Rule />
        <main id="main">{children}</main>
        <footer>
          <Rule />
          <p>{DISCLAIMER_SHORT}</p>
          <p>mit licence · results are deleted after 30 days</p>
        </footer>
      </body>
    </html>
  );
}
