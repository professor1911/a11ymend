# @a11ymend/report

[![npm version of @a11ymend/report](https://img.shields.io/npm/v/%40a11ymend%2Freport?label=npm)](https://www.npmjs.com/package/@a11ymend/report)

Report writers for [a11ymend](https://github.com/professor1911/a11ymend) scan results. v0.1 writes JSON; HTML and PDF are planned.

```bash
npm install @a11ymend/report
```

```ts
import { writeJsonReport } from "@a11ymend/report";
await writeJsonReport(result, "a11y-report.json");
```
