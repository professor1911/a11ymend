# a11ymend

CLI that helps find and fix website accessibility issues.

```bash
npx playwright install chromium   # once
npx a11ymend scan https://example.com --output a11y-report.json
```

Exit codes: `0` = no issues at or above `--fail-on`, `1` = issues found, `2` = the scan could not run.

Automated tools catch only part of WCAG issues. Manual testing is still needed. Full docs: https://github.com/professor1911/a11ymend
