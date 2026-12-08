# Contributing

Thanks for helping make the web more accessible. This guide covers setup, how changes get in, and a few project rules. By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a wrong result:** a scan flagged something that isn't a problem, missed one, or suggested the wrong fix. Use the "Wrong scan result" issue form.
- **Report a bug** or **suggest a feature** with the issue forms.
- **Improve the docs:** typos, unclear steps, missing examples.
- **Write code:** start with an issue labelled `good first issue` or `help wanted`, and say in the issue that you're working on it.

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
action.yml        the GitHub Action (composite; runs the CLI from npm)
fixtures/         HTML pages with known issues (see fixtures/README.md)
```

## Adding a fixture

Add a small HTML page to `fixtures/` with exactly one known issue, list it in `fixtures/README.md`, and add a case to `packages/core/test/scan.test.ts`.

## Wording rule

Never claim that the tool makes a site "compliant", "100% accessible" or "lawsuit-proof", in docs, output or code. Say that it "helps find and fix issues" and remind readers that manual testing is still needed.

## How changes get in

1. Fork the repo and create a branch from `main`, e.g. `fix/heading-order-false-positive`.
2. Keep each pull request to one change. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages: `feat(cli): …`, `fix(core): …`, `docs: …`.
3. If a published package changes, add a changeset: `pnpm changeset`.
4. Open a pull request and fill in the template. CI must pass: lint, type check, tests on Node 22 and 24, a Node 20 smoke test, an accessibility scan of the web demo (run through the GitHub Action in this repo), and a self-test of the action.
5. A maintainer reviews it. Small fixes are usually merged within a few days.

## Releasing the GitHub Action

The action has no version of its own: an empty `version` input runs the npm version in `packages/cli/package.json` at the tag being used. So release in this order:

1. Run `pnpm changeset version`, merge that, and publish the packages to npm.
2. Tag that commit `vX.Y.Z` and push the tag. Users pin `professor1911/a11ymend@vX.Y.Z`.

Don't move a release tag after it is published.

## Accessibility of the web demo

Changes to `apps/web` must keep every page at zero issues with `a11ymend scan --strict --fail-on minor`. CI checks this. They must also work with a keyboard alone, keep text contrast at 4.5:1 or more (`apps/web/test/contrast.test.ts`), and use only the existing four-colour palette.
