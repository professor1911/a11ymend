# Contributing

## Setup

Development needs Node.js 22.18+ and pnpm. The published packages run on Node 20+.

```bash
pnpm install
pnpm browsers      # installs Chromium for Playwright
pnpm test
```

## Scripts

| Script                      | What it does                                                              |
| --------------------------- | ------------------------------------------------------------------------- |
| `pnpm build`                | Build all packages with tsup                                              |
| `pnpm test`                 | Run Vitest (tests import package sources directly, so no build is needed) |
| `pnpm typecheck`            | Type-check all packages                                                   |
| `pnpm lint` / `pnpm format` | Biome check / auto-fix                                                    |
| `pnpm changeset`            | Record a change for the next release                                      |

## Layout

```
packages/core     scan() with Playwright + axe-core
packages/report   report writers
packages/cli      the `a11ymend` command
fixtures/         HTML pages with known issues (see fixtures/README.md)
```

## Adding a fixture

Add a small HTML page to `fixtures/` with exactly one known issue, list it in `fixtures/README.md`, and add a case to `packages/core/test/scan.test.ts`.

## Wording rule

Never claim that the tool makes a site "compliant", "100% accessible" or "lawsuit-proof", in docs, output or code. Say that it "helps find and fix issues" and remind readers that manual testing is still needed.
