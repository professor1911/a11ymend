# @a11ymend/core

Scan web pages for accessibility issues using Playwright and axe-core. Part of [a11ymend](https://github.com/professor1911/a11ymend).

```ts
import { scan } from "@a11ymend/core";
const result = await scan("https://example.com");
```

Run `npx playwright install chromium` once before the first scan.

Automated tools catch only part of WCAG issues. Manual testing is still needed.
