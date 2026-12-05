import { config } from "../lib/config";
import { ScanForm } from "./scan-form";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <h1>a11ymend web</h1>
      <p>
        scan one public web page for accessibility issues. runs axe-core in headless chromium, groups the results by
        fix.
      </p>

      <ScanForm />

      <p id="url-help">
        public http(s) pages only · ports 80 and 443 · {config.scansPerHour} scans per hour · results kept{" "}
        {config.retentionDays} days. e.g. <code>https://example.com/contact</code>
      </p>

      <h2>what it does</h2>
      <ul>
        <li>loads the page in headless chromium and runs axe-core (wcag 2.0–2.2, levels a and aa)</li>
        <li>groups issues by rule and fix type, with the selector and html of each element</li>
        <li>marks images that look decorative (spacers, borders) where the fix is alt=""</li>
        <li>lists items axe can't decide on their own under "needs manual review"</li>
      </ul>

      <h2>what it doesn't</h2>
      <ul>
        <li>prove compliance. automated checks catch only part of wcag issues</li>
        <li>test logged-in pages, other pages of the site, or how the page works with a keyboard</li>
      </ul>

      <h2>run it yourself</h2>
      <pre>
        <code>npx a11ymend scan https://example.com --output report.json</code>
      </pre>
      <p>
        free and open source (mit): <a href={config.sourceUrl}>{config.sourceUrl.replace("https://", "")}</a>
      </p>
    </>
  );
}
