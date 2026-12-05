import type { Metadata } from "next";
import { config } from "../../lib/config";

export const metadata: Metadata = { title: "privacy" };
export const dynamic = "force-dynamic";

export default function Privacy() {
  return (
    <>
      <h1>privacy</h1>
      <p>
        short version: we store what is needed to show your results, and delete it after {config.retentionDays} days.
      </p>

      <h2>what is stored</h2>
      <ul>
        <li>the url you scanned, when, how long it took, and whether it worked</li>
        <li>
          the scan result: rule ids, counts, css selectors and short html snippets of the elements with issues. not the
          full page
        </li>
        <li>for failed scans: the error message and technical details, to fix bugs</li>
        <li>if you report a wrong result: the rule, the element fingerprint, the page url and your comment</li>
      </ul>

      <h2>what is not stored</h2>
      <ul>
        <li>your ip address. it is held in memory for up to an hour to apply the rate limit, then dropped</li>
        <li>cookies, accounts or tracking. there are no analytics on this site</li>
        <li>the full html of the scanned page</li>
      </ul>

      <h2>who can see it</h2>
      <p>
        anyone with the link to a result can open it, so don't share result links for pages you want to keep private.
        result links are random and not listed anywhere. the site operator can see all scans in an admin view.
      </p>

      <h2>deletion</h2>
      <p>
        scans and reports are deleted automatically {config.retentionDays} days after the scan. to have something
        deleted sooner, open an issue at{" "}
        <a href={`${config.sourceUrl}/issues`}>{config.sourceUrl.replace("https://", "")}/issues</a> with the result
        link.
      </p>

      <h2>who processes it</h2>
      <p>
        the site runs on a hosting provider chosen by the operator (fly.io in the default setup), which stores the
        database. scanned pages are loaded by our server, so the sites you scan see our server, not you.
      </p>

      <h2>contact</h2>
      <p>
        questions or deletion requests: <a href={`${config.sourceUrl}/issues`}>open an issue</a>. security problems:
        report them privately via <a href={`${config.sourceUrl}/security`}>github security advisories</a>.
      </p>

      <h2>error tracking</h2>
      <p>
        if enabled by the operator, errors are sent to sentry with the scan id and the step that failed (for example
        "navigate"). no ip addresses are sent.
      </p>
    </>
  );
}
