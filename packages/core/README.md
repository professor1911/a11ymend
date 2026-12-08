# @a11ymend/core

[![npm version of @a11ymend/core](https://img.shields.io/npm/v/%40a11ymend%2Fcore?label=npm)](https://www.npmjs.com/package/@a11ymend/core)

Scan web pages for accessibility issues using Playwright and axe-core. Part of [a11ymend](https://github.com/professor1911/a11ymend).

```bash
npm install @a11ymend/core
```

```ts
import { scan, scanSite } from "@a11ymend/core";

const result = await scan("https://example.com"); // one page, schemaVersion 1

// Several pages: a list, a sitemap, or a crawl. Issues on many pages are merged in site.groups.
const site = await scanSite(["https://example.com"], { crawl: true, maxPages: 20 });
```

Run `npx playwright install chromium` once before the first scan.

Automated tools catch only part of WCAG issues. Manual testing is still needed.
