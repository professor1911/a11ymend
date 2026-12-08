# a11ymend

## 0.3.0

### Minor Changes

- 4d9c0c1: Multi-page scanning.
  
  - `a11ymend scan` takes several targets, `--urls <file>`, `--sitemap <url>` and `--crawl` (with `--max-pages`, `--max-depth`, `--concurrency` and `--keep-query`). Crawling stays on the same origin, follows robots.txt, and skips file downloads, sign-in/sign-out and data-changing links.
  - Issues that repeat across pages (shared headers and footers) are merged into site-level groups with a page count, so one fix can be seen to cover many pages.
  - JSON reports use `schemaVersion: 2`: every v1 field is still there, plus `pages[]` and `site` (`groups`, `summary`, `discovery`, `notes`). `scan()` still returns v1; the new `scanSite()` returns v2.
  - One failed page no longer fails the run; `--fail-on-error` restores that. Exit code 2 now means every page failed.
  - New `--markdown <file>` and `toMarkdownSummary()` for CI job summaries and PR comments.
  - `--header` values are now sent only to the target's origin, never to third-party resources or cross-origin redirects.
  - Requests use the User-Agent `a11ymend/<version> (+https://github.com/professor1911/a11ymend)`.

### Patch Changes

- fb33bb6: `--help` now starts with a quick start (`npx playwright install chromium`, then `npx a11ymend scan <url>`), and `scan --help` lists examples and exit codes.
- Updated dependencies [4d9c0c1]
  - @a11ymend/core@0.3.0
  - @a11ymend/report@0.3.0

## 0.2.0

### Minor Changes

- 4d9c0c1: Multi-page scanning.
  
  - `a11ymend scan` takes several targets, `--urls <file>`, `--sitemap <url>` and `--crawl` (with `--max-pages`, `--max-depth`, `--concurrency` and `--keep-query`). Crawling stays on the same origin, follows robots.txt, and skips file downloads, sign-in/sign-out and data-changing links.
  - Issues that repeat across pages (shared headers and footers) are merged into site-level groups with a page count, so one fix can be seen to cover many pages.
  - JSON reports use `schemaVersion: 2`: every v1 field is still there, plus `pages[]` and `site` (`groups`, `summary`, `discovery`, `notes`). `scan()` still returns v1; the new `scanSite()` returns v2.
  - One failed page no longer fails the run; `--fail-on-error` restores that. Exit code 2 now means every page failed.
  - New `--markdown <file>` and `toMarkdownSummary()` for CI job summaries and PR comments.
  - `--header` values are now sent only to the target's origin, never to third-party resources or cross-origin redirects.
  - Requests use the User-Agent `a11ymend/<version> (+https://github.com/professor1911/a11ymend)`.

### Patch Changes

- fb33bb6: `--help` now starts with a quick start (`npx playwright install chromium`, then `npx a11ymend scan <url>`), and `scan --help` lists examples and exit codes.
- Updated dependencies [4d9c0c1]
  - @a11ymend/core@0.2.0
  - @a11ymend/report@0.2.0
