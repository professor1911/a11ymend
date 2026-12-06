import { config } from "../lib/config";
import { CodeBlock } from "./code-block";
import { ScanForm } from "./scan-form";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Fixed messages per error code: nothing from the query string is shown as-is except the URL in the input. */
function errorMessage(code: string, retry: string): string | null {
  switch (code) {
    case "":
      return null;
    case "invalid_url":
      return "That doesn't look like a valid web address. Use a full URL, like https://example.com.";
    case "blocked_target":
      return "That address can't be scanned. Only public pages on ports 80 and 443 are allowed.";
    case "dns_failed":
      return "We couldn't find that site. Check the address and try again.";
    case "rate_limited": {
      const minutes = /^\d{1,3}$/.test(retry) ? Number(retry) : null;
      return `You've reached ${config.scansPerHour} scans this hour.${minutes ? ` Try again in ${minutes} min.` : ""}`;
    }
    case "queue_full":
      return "Too many scans are waiting right now. Please try again in a minute.";
    default:
      return "Something went wrong on our side. Please try again.";
  }
}

export default async function Home({ searchParams }: Props) {
  const params = await searchParams;
  const error = errorMessage(first(params.error), first(params.retry));
  const url = first(params.url).slice(0, 2048);

  return (
    <>
      <section className="intro">
        {/* One main heading for screen-reader navigation; the visible page starts with the sentence below. */}
        <h1 className="visually-hidden">a11ymend</h1>
        <p className="lead">
          Paste a public URL. a11ymend loads it, runs axe-core, and groups the issues by how to fix them.
        </p>
        <ScanForm defaultUrl={url} error={error} />
      </section>

      <section className="split">
        <div>
          <h2>What it checks</h2>
          <ul>
            <li>WCAG 2.0–2.2 level A and AA rules, in a real browser</li>
            <li>The selector and HTML of every element with an issue</li>
            <li>Images that look decorative, where the fix is alt=""</li>
          </ul>
        </div>
        <div>
          <h2>What it doesn't</h2>
          <ul>
            <li>Prove compliance. Automated checks catch only part of WCAG</li>
            <li>Test logged-in pages or other pages of the site</li>
            <li>Replace testing with a keyboard and a screen reader</li>
          </ul>
        </div>
      </section>

      <section>
        <h2>Run it yourself</h2>
        <CodeBlock
          label="commands"
          code={"npx playwright install chromium   # once\nnpx a11ymend scan https://example.com"}
        />
        <p className="note">
          Needs Node.js 20 or later. To run from source, <a href={config.sourceUrl}>clone the repo</a>.
        </p>
      </section>
    </>
  );
}
