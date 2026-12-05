# a11ymend

**Helps find and fix website accessibility issues.** An open-source TypeScript library and CLI that scans pages with [axe-core](https://github.com/dequelabs/axe-core) in a real browser and outputs structured results. It is built so that AI-generated code fixes and proof-of-work reports can be added on top.

> **Important:** Automated tools catch only part of WCAG issues. a11ymend does not certify compliance or protect against legal claims. Manual testing, including with screen readers and keyboard-only navigation, is still needed.

**Status:** v0.1 covers scanning, JSON reports and the CLI. AI fixes, HTML/PDF reports and the GitHub Action are on the [roadmap](#roadmap).

## Quick start

```bash
# One-time: install the headless browser Playwright uses
npx playwright install chromium

# Scan a live site
npx a11ymend scan https://example.com

# Scan a local file and save the full JSON report
npx a11ymend scan ./dist/index.html --output a11y-report.json
```

Requires Node.js 20 or later.

## CLI

```
a11ymend scan <url|file> [options]

  -o, --output <file>   write the full JSON report to this file
  --tags <list>         comma-separated axe-core tags (default: wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa)
  --fail-on <impact>    minor | moderate | serious | critical | none   (default: minor)
  --strict              also run best-practice rules (heading-order, landmarks, …)
  --exclude <selector>  leave matching elements out of the scan (repeatable)
  --ignore-third-party  leave out known third-party widgets (map controls, captcha badges)
  -H, --header <h>      extra HTTP header, "Name: value" (repeatable), e.g. for basic auth
  --timeout <ms>        page load timeout (default: 30000)
  -q, --quiet           only print errors
```

| Exit code | Meaning                                                                |
| --------- | ---------------------------------------------------------------------- |
| `0`       | No issues at or above `--fail-on`                                      |
| `1`       | Issues found at or above `--fail-on`                                   |
| `2`       | The scan could not run (bad input, page did not load, browser missing) |

Issues are grouped by rule and fix type, with a breakdown by element pattern, so 12 table rows from one template show as `12× <tr aria-label data-route role tabindex>`. Images without alt text are split into **likely decorative** (spacers, borders, tiny images; fix: `alt=""`) and **needs a description**. This is a heuristic: each issue says why it was classified that way, so check before applying.

**Scope flags.** `--strict` adds axe-core best-practice rules. These aren't WCAG failures, but they often matter to users. `--ignore-third-party` leaves out a short built-in list of widget roots (`.leaflet-control-container`, `.gm-style`, `.mapboxgl-control-container`, `.maplibregl-control-container`, `.grecaptcha-badge`). Add your own with `--exclude "#chat-widget"`. Excluded parts of the page still affect your users, and every report records what was excluded.

## Library

```ts
import { scan } from "@a11ymend/core";
import { writeJsonReport } from "@a11ymend/report";

const result = await scan("https://example.com", { tags: ["wcag2a", "wcag2aa"] });

console.log(result.summary); // { total, byImpact, byRule }
for (const issue of result.issues) {
  console.log(issue.impact, issue.ruleId, issue.selector, issue.wcag);
}
await writeJsonReport(result, "a11y-report.json");
```

To scan many pages, pass your own Playwright browser so it starts only once:

```ts
import { chromium } from "playwright";
const browser = await chromium.launch();
for (const url of urls) await scan(url, { browser });
await browser.close();
```

### Result format (`schemaVersion: 1`)

| Field                                                     | Description                                                                                                                                                                                                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issues[]`                                                | One entry per failing element: `ruleId`, `impact`, `wcag` (e.g. `["1.1.1"]`), `selector`, `html`, `description`, `helpUrl`, `failureSummary`, `fingerprint`, and for images a `fix` hint (`mark-decorative` / `describe-image`, with `suggestion` and `reason`) |
| `needsReview[]`                                           | Items axe could not decide automatically. A person needs to check these.                                                                                                                                                                                        |
| `groups[]`                                                | `issues` grouped by rule and fix type: `fixType`, `suggestion`, `count`, `patterns` (element pattern breakdown), `example`, `fingerprints`                                                                                                                      |
| `summary`                                                 | Counts by impact and by rule (for `issues` only)                                                                                                                                                                                                                |
| `config`                                                  | Tags, include/exclude selectors, `strict` and `ignoreThirdParty`, so a report shows exactly what was checked                                                                                                                                                    |
| `fingerprint`                                             | Stable hash of rule, selector and page path. It is the same on staging and production, so scans can be compared.                                                                                                                                                |
| `tool`, `target`, `scannedAt`, `durationMs`, `disclaimer` | Metadata                                                                                                                                                                                                                                                        |

## Web demo

[apps/web](apps/web) is a small hosted page where people can scan one public URL without installing anything. It has SSRF protection, rate limits, 30-day retention and an admin view. See its README for deploying to Fly.io or Cloud Run.

## Packages

| Package                               | Description                                            |
| ------------------------------------- | ------------------------------------------------------ |
| [`a11ymend`](packages/cli)            | CLI                                                    |
| [`@a11ymend/core`](packages/core)     | `scan()` and result types                              |
| [`@a11ymend/report`](packages/report) | Report writers (JSON now)                              |
| [`apps/web`](apps/web)                | Hosted web demo (Next.js): try a11ymend in the browser |

## Roadmap

- **v0.2:** AI-suggested fixes for the most common issues (alt text, form labels, contrast, heading order, link text), with your own LLM key (OpenAI, Anthropic, or local via Ollama). Fixes are applied to HTML, JSX and Shopify Liquid, with a diff preview and confirmation.
- **Custom rules** for gaps axe-core does not cover: `onfocus="blur()"` (hides keyboard focus), `javascript:` links, and broken image paths.
- **v0.3:** HTML and PDF reports, an accessibility-statement generator, and a GitHub Action that fails PRs that add new issues.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. axe-core is a dependency under MPL-2.0.
