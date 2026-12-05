# @a11ymend/report

Report writers for [a11ymend](https://github.com/professor1911/a11ymend) scan results. v0.1 writes JSON; HTML and PDF are planned.

```ts
import { writeJsonReport } from "@a11ymend/report";
await writeJsonReport(result, "a11y-report.json");
```
