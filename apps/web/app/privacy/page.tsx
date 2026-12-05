import type { Metadata } from "next";
import { config } from "../../lib/config";

export const metadata: Metadata = { title: "Privacy" };
export const dynamic = "force-dynamic";

export default function Privacy() {
  const issues = `${config.sourceUrl}/issues`;
  return (
    <>
      <h1>Privacy</h1>
      <p className="lead">
        We store what's needed to show your results, and delete it after {config.retentionDays} days.
      </p>

      <section>
        <h2>What is stored</h2>
        <ul>
          <li>The URL you scanned, when, how long it took, and whether it worked.</li>
          <li>
            The scan result: rule names, counts, CSS selectors and short HTML snippets of elements with issues. Never
            the full page.
          </li>
          <li>For failed scans, the error details, so we can fix bugs.</li>
          <li>If you report a wrong result: the rule, the element fingerprint, the page URL and your comment.</li>
        </ul>
      </section>

      <section>
        <h2>What is not stored</h2>
        <ul>
          <li>Your IP address. It's kept in memory for up to an hour for rate limits, then dropped.</li>
          <li>Cookies, accounts or tracking. There are no analytics on this site.</li>
        </ul>
      </section>

      <section>
        <h2>Who can see it</h2>
        <p>
          Anyone with the link to a result can open it, so don't share links to results you want to keep private. Result
          links are random and not listed anywhere. The operator can see all scans in an admin view.
        </p>
      </section>

      <section>
        <h2>Who processes it</h2>
        <p>
          The site runs on a hosting provider chosen by the operator (Fly.io in the default setup), which stores the
          database. Scanned pages are loaded by our server, so the sites you scan see our server, not you. If error
          tracking is turned on, errors go to Sentry with the scan ID and the step that failed, but no IP addresses.
        </p>
      </section>

      <section>
        <h2>Deletion and contact</h2>
        <p>
          Scans and reports are deleted automatically {config.retentionDays} days after the scan. To have something
          deleted sooner, or for any question, <a href={issues}>open an issue on GitHub</a> with the result link. Report
          security problems privately through <a href={`${config.sourceUrl}/security`}>GitHub security advisories</a>.
        </p>
      </section>
    </>
  );
}
