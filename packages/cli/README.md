# a11ymend

[![npm version of a11ymend](https://img.shields.io/npm/v/a11ymend?label=npm)](https://www.npmjs.com/package/a11ymend)

CLI that helps find and fix website accessibility issues. Requires Node.js 20 or later.

```bash
npx playwright install chromium   # once: the browser a11ymend uses
npx a11ymend scan https://example.com
npx a11ymend scan https://example.com --output a11y-report.json --strict

# Several pages: a list, a sitemap, or a crawl
npx a11ymend scan https://example.com/ https://example.com/pricing
npx a11ymend scan --sitemap https://example.com/sitemap.xml --max-pages 50
npx a11ymend scan https://example.com --crawl --max-pages 30
```

Issues that repeat across pages (a shared header or footer) are merged into one site-level group, so you can see what to fix once.

Run `npx a11ymend scan --help` for all options. To run from source instead, see [Run from source](https://github.com/professor1911/a11ymend#run-from-source).

Exit codes: `0` = no issues at or above `--fail-on`, `1` = issues found, `2` = the scan could not run (or every page failed).

Automated tools catch only part of WCAG issues. Manual testing is still needed. Full docs: https://github.com/professor1911/a11ymend
