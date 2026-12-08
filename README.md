# a11ymend

[![CI](https://github.com/professor1911/a11ymend/actions/workflows/ci.yml/badge.svg)](https://github.com/professor1911/a11ymend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Contributor Covenant](https://img.shields.io/badge/Contributor%20Covenant-2.0-4baaaa.svg)](CODE_OF_CONDUCT.md)
[![npm version of a11ymend](https://img.shields.io/npm/v/a11ymend?label=a11ymend)](https://www.npmjs.com/package/a11ymend)
[![npm version of @a11ymend/core](https://img.shields.io/npm/v/%40a11ymend%2Fcore?label=%40a11ymend%2Fcore)](https://www.npmjs.com/package/@a11ymend/core)
[![npm version of @a11ymend/report](https://img.shields.io/npm/v/%40a11ymend%2Freport?label=%40a11ymend%2Freport)](https://www.npmjs.com/package/@a11ymend/report)

**Helps find and fix website accessibility issues.** An open-source TypeScript library and CLI that scans pages with [axe-core](https://github.com/dequelabs/axe-core) in a real browser and outputs structured results. It is built so that AI-generated code fixes and proof-of-work reports can be added on top.

> **Important:** Automated tools catch only part of WCAG issues. a11ymend does not certify compliance or protect against legal claims. Manual testing, including with screen readers and keyboard-only navigation, is still needed.

**Try it online:** [a11ymend.fly.dev](https://a11ymend.fly.dev). Paste a public URL and get grouped results, no install needed.

**Status:** scanning one page or a whole site, JSON and Markdown reports, the CLI and a GitHub Action. AI fixes and HTML/PDF reports are on the [roadmap](#roadmap).

## Quick start

Requires Node.js 20 or later.

```bash
# One-time: install the headless browser Playwright uses
npx playwright install chromium

# Scan a live site
npx a11ymend scan https://example.com

# Scan a local file and save the full JSON report
npx a11ymend scan ./dist/index.html --output a11y-report.json
```

### Run from source

To work on a11ymend or try unreleased changes, clone the repo. This needs Node.js 22.18 or later and [pnpm](https://pnpm.io/installation).

```bash
git clone https://github.com/professor1911/a11ymend.git
cd a11ymend
pnpm install
pnpm browsers   # one-time: installs the Chromium that Playwright uses
pnpm build
node packages/cli/dist/bin.js scan https://example.com
```

## CLI

```
a11ymend scan [targets...] [options]

Pages
  [targets...]          URLs, hostnames or local HTML files (one or more)
  --urls <file>         more targets from a text file, one URL per line (# starts a comment)
  --sitemap <url>       pages from a sitemap.xml or sitemap index (.xml.gz works too)
  --crawl               follow same-origin links from the start URL (respects robots.txt)
  --max-pages <n>       most pages to visit when crawling or reading a sitemap (default: 20, at most 200)
  --max-depth <n>       how many links deep to crawl (default: 3)
  --concurrency <n>     pages scanned at the same time (default: 2, at most 8)
  --keep-query          treat ?p=1 and ?p=2 as different pages (default: one page per path)

Rules and scope
  --tags <list>         comma-separated axe-core tags (default: wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa)
  --strict              also run best-practice rules (heading-order, landmarks, …)
  --exclude <selector>  leave matching elements out of the scan (repeatable)
  --ignore-third-party  leave out known third-party widgets (map controls, captcha badges)

Output and exit code
  -o, --output <file>   write the full JSON report to this file
  --markdown <file>     write a Markdown summary (for CI job summaries and PR comments)
  --fail-on <impact>    minor | moderate | serious | critical | none   (default: minor)
  --fail-on-error       exit 2 if any page could not be scanned
  -q, --quiet           only print errors

Requests
  -H, --header <h>      extra HTTP header, "Name: value" (repeatable), e.g. for basic auth
  --timeout <ms>        page load timeout per page (default: 30000)
```

| Exit code | Meaning                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| `0`       | No issues at or above `--fail-on`                                                                           |
| `1`       | Issues found at or above `--fail-on`, on any page                                                           |
| `2`       | The scan could not run: bad input, browser missing, or every page failed (any page, with `--fail-on-error`) |

### Scan a whole site

```bash
# A few pages
npx a11ymend scan https://example.com/ https://example.com/pricing https://example.com/contact

# Every page in the sitemap (up to --max-pages)
npx a11ymend scan --sitemap https://example.com/sitemap.xml --max-pages 50 -o report.json

# Follow links from the home page
npx a11ymend scan https://example.com --crawl --max-pages 30 --max-depth 2
```

Each page gets one short line as it finishes. Then issues found on several pages are merged into **site-level groups**. A header or footer from one template shows up once, for example `link-name on 18/20 pages header > a.icon-search`, with "fix it once in the shared template". Groups are sorted by impact, then by the number of pages they affect.

- One page failing (a 404, a timeout) doesn't stop the run. It is listed as failed, and the exit code depends on the pages that were scanned. Use `--fail-on-error` to fail the run instead.
- Crawling stays on the start URL's origin and follows `robots.txt`. It skips links to files (PDFs, images), sign-in and sign-out pages, and links that change data (add to cart, checkout, delete, remove, unsubscribe). It never submits forms.
- Pages are compared without their fragment and tracking parameters (`utm_*`, `gclid`, …), and by default only one page per path is scanned, because `/product?id=1` and `/product?id=2` usually share a template. Use `--keep-query` for sites where the query is the page, such as WordPress `?p=123` permalinks.
- Requests identify themselves as `a11ymend/<version> (+https://github.com/professor1911/a11ymend)`.
- `--header` values go only to the origins you list (and the sitemap's origin): never to third-party resources, other sites in a sitemap, or a redirect to another site. With headers set, a page on a local address can't load resources from a different local origin (Chromium's Local Network Access rules). Same-origin resources are fine.
- There's a hard limit of 200 pages per run.

Issues are grouped by rule and fix type, with a breakdown by element pattern, so 12 table rows from one template show as `12× <tr aria-label data-route role tabindex>`. Images without alt text are split into **likely decorative** (spacers, borders, tiny images; fix: `alt=""`) and **needs a description**. This is a heuristic: each issue says why it was classified that way, so check before applying.

**Scope flags.** `--strict` adds axe-core best-practice rules. These aren't WCAG failures, but they often matter to users. `--ignore-third-party` leaves out a short built-in list of widget roots (`.leaflet-control-container`, `.gm-style`, `.mapboxgl-control-container`, `.maplibregl-control-container`, `.grecaptcha-badge`). Add your own with `--exclude "#chat-widget"`. Excluded parts of the page still affect your users, and every report records what was excluded.

## GitHub Action

Scan pages in CI. The action installs the a11ymend CLI from npm (a pinned version), caches Playwright's Chromium, writes a job summary, uploads the JSON report as an artifact and, if you want, comments on the pull request. It never changes your code.

Pin it to a release tag such as `@v0.2.0`. The action then runs the matching npm version.

**A static site, built in the workflow:**

```yaml
name: Accessibility
on: pull_request

permissions:
  contents: read
  pull-requests: write # only needed for pr-comment

jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm ci && npm run build # writes ./dist
      - uses: professor1911/a11ymend@v0.2.0
        with:
          start-command: python3 -m http.server 8080 --directory dist
          wait-on: http://localhost:8080/
          urls: http://localhost:8080/
          crawl: true
          max-pages: 30
          pr-comment: true
```

**A Next.js app, served by its production server** (for Vite, use `npm run preview` and `http://localhost:4173`):

```yaml
- run: npm ci && npm run build
- uses: professor1911/a11ymend@v0.2.0
  with:
    start-command: npm start -- -p 3000
    wait-on: http://localhost:3000
    urls: |
      http://localhost:3000/
      http://localhost:3000/pricing
      http://localhost:3000/contact
    fail-on: serious
```

**A deployed site, from its sitemap, every Monday:**

```yaml
name: Weekly accessibility scan
on:
  schedule:
    - cron: "0 6 * * 1"
  workflow_dispatch:

jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - uses: professor1911/a11ymend@v0.2.0
        with:
          sitemap: https://example.com/sitemap.xml
          max-pages: 100
          fail-on: critical
```

| Input                                           | Default                 | Description                                                                                                                       |
| ----------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `urls`                                          |                         | Pages to scan, separated by spaces or new lines                                                                                   |
| `urls-file`                                     |                         | Text file with one URL per line                                                                                                   |
| `sitemap`                                       |                         | Sitemap or sitemap index URL                                                                                                      |
| `crawl`, `max-pages`, `max-depth`, `keep-query` | `false`, 20, 3, `false` | Crawl same-origin links from the first URL (see [Scan a whole site](#scan-a-whole-site))                                          |
| `fail-on`                                       | `serious`               | Fail if any issue is at or above this impact (`minor`, `moderate`, `serious`, `critical`, `none`)                                 |
| `fail-on-error`                                 | `false`                 | Also fail if any page could not be scanned                                                                                        |
| `strict`, `exclude`, `ignore-third-party`       |                         | Same as the CLI flags; `exclude` takes one selector per line                                                                      |
| `headers`                                       |                         | `Name: value` per line, e.g. `Authorization: Basic ${{ secrets.STAGING_AUTH }}`. Masked in logs, sent only to the scanned origins |
| `start-command`, `wait-on`, `wait-timeout`      | timeout `60` s          | Start a local server in the background and wait until `wait-on` answers                                                           |
| `working-directory`                             | `.`                     | Folder for `start-command`, `urls-file` and `output`                                                                              |
| `output`                                        | `a11ymend-report.json`  | Where the JSON report is written                                                                                                  |
| `artifact-name`                                 | `a11ymend-report`       | Name of the uploaded artifact (report and summary); empty to skip                                                                 |
| `pr-comment`                                    | `false`                 | Comment on the pull request and update that one comment on later pushes. Needs `pull-requests: write`                             |
| `version`                                       | this release            | npm version of `a11ymend` to run                                                                                                  |

Outputs: `report-path`, `total`, `critical`, `serious` and `exit-code`.

- The job summary shows counts by impact, the issues to fix first (shared-template issues once, with the pages they're on), pages that could not be scanned, and the disclaimer.
- Put header values in `secrets.*`: GitHub masks those everywhere. It prints a step's inputs before the action runs, so if you build a value in an earlier step (for example base64 of `user:password`), mask it there with `echo "::add-mask::$value"`.
- Pull requests from forks get a read-only token, so `pr-comment` can't post there. The job summary and the artifact still work.
- Tested on `ubuntu-latest`. On macOS and Windows runners it should work, but `start-command` runs in bash.
- Automated checks find only some accessibility issues. A passing job doesn't mean a site is accessible or compliant.

The action lives in this repository and is used as `professor1911/a11ymend@<tag>`. GitHub Marketplace listings must come from a repository without workflow files, so a Marketplace listing will come later from a separate `a11ymend-action` repository.

## Library

```bash
npm install @a11ymend/core @a11ymend/report
npx playwright install chromium   # once
```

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

To scan several pages, use `scanSite()`. It starts the browser once and gives each page its own context:

```ts
import { scanSite } from "@a11ymend/core";
import { toMarkdownSummary, writeJsonReport } from "@a11ymend/report";

const site = await scanSite(["https://example.com"], { crawl: true, maxPages: 30 });
for (const group of site.site.groups) {
  console.log(group.impact, group.ruleId, `${group.pageCount} pages`, group.selector);
}
await writeJsonReport(site, "a11y-report.json");
console.log(toMarkdownSummary(site));
```

`scanSite()` takes everything `scan()` takes, plus `sitemap`, `crawl`, `maxPages`, `maxDepth`, `concurrency`, `keepQuery` and an `onPage` callback. `scan()` is unchanged and still returns `schemaVersion: 1`.

### Result format

The CLI writes `schemaVersion: 2`, for one page or many. It is a superset of version 1: every v1 field is still there and means the same thing, now counted over all scanned pages. Code that reads `summary.total`, `issues` or `groups` keeps working.

| Field                                                     | Description                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issues[]`                                                | One entry per failing element: `ruleId`, `impact`, `wcag` (e.g. `["1.1.1"]`), `selector`, `html`, `description`, `helpUrl`, `failureSummary`, `fingerprint`, and for images a `fix` hint (`mark-decorative` / `describe-image`, with `suggestion` and `reason`). In v2, `page` is the URL it was found on. |
| `needsReview[]`                                           | Items axe could not decide automatically. A person needs to check these.                                                                                                                                                                                                                                   |
| `groups[]`                                                | `issues` grouped by rule and fix type: `fixType`, `suggestion`, `count`, `patterns` (element pattern breakdown), `example`, `fingerprints`                                                                                                                                                                 |
| `summary`                                                 | Counts by impact and by rule (for `issues` only)                                                                                                                                                                                                                                                           |
| `config`                                                  | Tags, include/exclude selectors, `strict` and `ignoreThirdParty`, so a report shows exactly what was checked                                                                                                                                                                                               |
| `fingerprint`                                             | Stable hash of rule, selector and page path. It is the same on staging and production, so scans can be compared.                                                                                                                                                                                           |
| `pages[]` (v2)                                            | One entry per page: `url`, `status` (`scanned` / `failed` / `skipped`), `depth`, `foundOn`, its own `summary`, `issues`, `groups` and `needsReview`, and `error` or `skippedReason`                                                                                                                        |
| `site.groups[]` (v2)                                      | The same issue (rule, fix type, selector, element pattern) across pages: `pageCount`, `pages`, `selector`, `pattern`, `example`, `fingerprints`. Sorted by impact, then pages affected.                                                                                                                    |
| `site.summary` (v2)                                       | Totals by impact and rule, plus `pagesScanned`, `pagesFailed`, `pagesSkipped` and `needsReview`                                                                                                                                                                                                            |
| `site.discovery`, `site.notes` (v2)                       | How pages were found (targets, sitemap, crawl limits) and anything worth knowing, such as "Stopped at 20 pages"                                                                                                                                                                                            |
| `tool`, `target`, `scannedAt`, `durationMs`, `disclaimer` | Metadata                                                                                                                                                                                                                                                                                                   |

## Web demo

[apps/web](apps/web) runs at [a11ymend.fly.dev](https://a11ymend.fly.dev): a small hosted page where people can scan one public URL without installing anything. It has SSRF protection, rate limits, 30-day retention and an admin view. See its README for deploying to Fly.io or Cloud Run.

## Packages

| Package                               | Description                                            |
| ------------------------------------- | ------------------------------------------------------ |
| [`a11ymend`](packages/cli)            | CLI                                                    |
| [`@a11ymend/core`](packages/core)     | `scan()`, `scanSite()` and result types                |
| [`@a11ymend/report`](packages/report) | Report writers: JSON and a Markdown summary            |
| [`apps/web`](apps/web)                | Hosted web demo (Next.js): try a11ymend in the browser |
| [`action.yml`](action.yml)            | GitHub Action                                          |

## Roadmap

- **Next:** AI-suggested fixes for the most common issues (alt text, form labels, contrast, heading order, link text), with your own LLM key (OpenAI, Anthropic, or local via Ollama). Fixes are applied to HTML, JSX and Shopify Liquid, with a diff preview and confirmation.
- **Custom rules** for gaps axe-core does not cover: `onfocus="blur()"` (hides keyboard focus), `javascript:` links, and broken image paths.
- **Later:** HTML and PDF reports, an accessibility-statement generator, and a baseline mode for the GitHub Action that fails only on issues a pull request adds.

## Contributing

Contributions of every size are welcome: bug reports, wrong-result reports, docs, rules and code.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) to set up the project. Setup takes a few minutes.
- Look for issues labelled [good first issue](https://github.com/professor1911/a11ymend/labels/good%20first%20issue) or [help wanted](https://github.com/professor1911/a11ymend/labels/help%20wanted).
- A scan got something wrong? [Report a wrong result](https://github.com/professor1911/a11ymend/issues/new?template=wrong_result.yml). These reports improve the rules the most.
- Questions and ideas go in [Discussions](https://github.com/professor1911/a11ymend/discussions).

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please report security problems privately, as described in [SECURITY.md](SECURITY.md), not in public issues.

## Accessibility of this project

A tool that checks accessibility should be accessible itself. The web demo is scanned with `a11ymend --strict` in CI on every pull request and must report no issues. Its text uses Atkinson Hyperlegible, a typeface designed for low-vision readers. If anything in the CLI output, the docs or the web demo is hard to use with a screen reader, keyboard or zoom, please [open an issue](https://github.com/professor1911/a11ymend/issues/new?template=bug_report.yml). We treat it as a bug.

## License

MIT. axe-core is a dependency under MPL-2.0.
