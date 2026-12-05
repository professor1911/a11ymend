# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: **Security → Report a vulnerability** on
https://github.com/professor1911/a11ymend/security. Don't open a public issue for them.

Include what you found, how to reproduce it, and what an attacker could do with it. You'll get a reply
within a few days. Fixes are released as soon as possible, and you'll be credited unless you'd rather not be.

## Scope

- `@a11ymend/core`, `@a11ymend/report` and the `a11ymend` CLI
- the web demo in `apps/web`, especially the SSRF guard (`lib/ip-policy.ts`, `lib/egress-proxy.ts`),
  rate limits and admin authentication

Please don't run load tests or automated scanners against a hosted instance of the demo.
