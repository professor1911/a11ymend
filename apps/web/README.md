# a11ymend web demo

A hosted page where people can try a11ymend without installing it: enter a URL and get grouped results, a JSON download, and a "report wrong result" button. Built with Next.js (App Router) on top of `@a11ymend/core`.

a11ymend helps find and fix accessibility issues. Automated checks catch only part of WCAG issues, so manual testing is still needed. The demo never claims a page is compliant.

## Pages and API

| Path                                                             | What it is                                                                                                                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                              | URL prompt                                                                                                                                          |
| `/scans/:id`                                                     | Results (shareable link); live status while queued or running                                                                                       |
| `/privacy`                                                       | What's stored, 30-day deletion                                                                                                                      |
| `/admin`                                                         | Recent scans, failures with stack traces, top rules, wrong-result reports (HTTP Basic Auth)                                                         |
| `POST /api/scans` `{"url": "…"}`                                 | `202 {id, status, queuePosition}` · `400 invalid_url / dns_failed` · `403 blocked_target` · `429 rate_limited` (+ `Retry-After`) · `503 queue_full` |
| `GET /api/scans/:id`                                             | Status, result, public error message (never a stack trace)                                                                                          |
| `GET /api/scans/:id/report.json`                                 | The full `ScanResult` as a download                                                                                                                 |
| `POST /api/scans/:id/feedback` `{fingerprint, ruleId, comment?}` | Report a wrong result (`201`)                                                                                                                       |
| `GET /api/health`                                                | Health check                                                                                                                                        |

## How it works

- **One shared Chromium.** At most 2 scans run at once and at most 20 wait. Each scan has a 30 s overall limit, enforced with an `AbortSignal`. The browser is relaunched if it crashes.
- **SSRF protection, in two layers.**
  1. The submitted URL is checked up front. It must be `http`/`https` on port 80 or 443, with no credentials. Its DNS answers must not include a private, loopback, link-local, CGNAT, metadata, multicast, reserved or IPv4-mapped/NAT64/6to4 address ([lib/ip-policy.ts](lib/ip-policy.ts)).
  2. **Every request Chromium makes goes through a forward proxy inside the app** ([lib/egress-proxy.ts](lib/egress-proxy.ts)). The proxy resolves DNS itself and connects to the exact IP it checked. That covers redirects, sub-resources, `fetch`/XHR, WebSockets and DNS rebinding. Localhost is proxied too (`<-loopback>`), and WebRTC is limited to proxied traffic.
- **Rate limits** are kept in memory: 5 scans and 30 wrong-result reports per hour per client IP. IPs are never written to disk.
- **Admin login** is throttled: after 10 wrong passwords in 15 minutes, that IP gets `429`. Failed attempts are logged without the IP.
- **Request bodies** to the JSON API are capped at 16 KB (`413` above). Rule-doc links in results are shown only if they point to dequeuniversity.com, because a scanned page can tamper with its own results.
- **Storage** is SQLite (`better-sqlite3`). Each scan row holds the URL, timestamps, duration, counts by impact and rule, status, error code, step, message and stack, and the result JSON (element snippets only, max 2 MB). Rows are deleted after 30 days: at startup and every hour. Scans that were interrupted by a restart are marked as failed.
- **Error tracking** with Sentry is optional (`SENTRY_DSN`). Each error is tagged with `scan.step` (`launch`, `navigate`, `axe-run`, `report`, `queue`), `scan.id` and `scan.error_code`. Pages that don't load or time out are sent as warnings, everything else as errors.

The queue, rate limits and SQLite file all assume **exactly one instance** with a persistent disk.

## Environment variables

| Variable                       | Default                     | Notes                                                                                                                     |
| ------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_PATH`                | `./data/a11ymend.db`        | Put it on the persistent volume (`/data/a11ymend.db` in Docker).                                                          |
| `ADMIN_PASSWORD`               | empty: admin disabled (404) | Any user name works; only the password is checked. Use a long random value.                                               |
| `ADMIN_ALLOW_HTTP`             | off                         | `1` allows `/admin` over plain http. Only for local dev and CI. In production, admin requires `X-Forwarded-Proto: https`. |
| `CLIENT_IP_HEADER`             | `fly-client-ip`             | `fly-client-ip` (Fly.io), `x-forwarded-for` (Cloud Run), or `none` (local: everyone shares one limit).                    |
| `TRUSTED_PROXY_HOPS`           | `1`                         | With `x-forwarded-for`, which entry from the end is the real client (1 = last).                                           |
| `SENTRY_DSN`                   | empty: off                  | Optional. `SENTRY_ENVIRONMENT` sets the environment name.                                                                 |
| `RATE_LIMIT_SCANS_PER_HOUR`    | `5`                         | Per client IP.                                                                                                            |
| `RATE_LIMIT_FEEDBACK_PER_HOUR` | `30`                        | Per client IP.                                                                                                            |
| `MAX_CONCURRENT_SCANS`         | `2`                         |                                                                                                                           |
| `MAX_QUEUED_SCANS`             | `20`                        |                                                                                                                           |
| `SCAN_TIMEOUT_MS`              | `30000`                     | Whole scan, including page load.                                                                                          |
| `RETENTION_DAYS`               | `30`                        | If you change it, update the privacy page wording to match.                                                               |
| `PORT`                         | `3000` (`8080` in Docker)   |                                                                                                                           |

## Local development

From the repository root:

```bash
pnpm install
pnpm browsers                 # Chromium for Playwright
pnpm build                    # builds @a11ymend/core (the app loads its dist)
cd apps/web
CLIENT_IP_HEADER=none ADMIN_PASSWORD=dev pnpm dev
```

Seed two demo results (`/scans/demo-done`, `/scans/demo-failed`): `pnpm seed:demo`.

Tests (SSRF guard, egress proxy with real Chromium, rate limiter, queue, storage, admin auth, colour contrast) run with the rest of the repo: `pnpm test` from the root.

## Deploy to Fly.io (main target)

One machine, plus a volume for SQLite. Run from the **repository root**:

```bash
fly launch --no-deploy --copy-config --config apps/web/fly.toml --name <your-app>   # or edit `app` in fly.toml
fly volumes create a11ymend_data --size 1 --region fra --config apps/web/fly.toml
fly secrets set ADMIN_PASSWORD="$(openssl rand -base64 24)" --config apps/web/fly.toml
fly secrets set SENTRY_DSN="https://…" --config apps/web/fly.toml        # optional
fly deploy . --config apps/web/fly.toml --dockerfile apps/web/Dockerfile
fly scale count 1 --config apps/web/fly.toml                              # keep a single machine
```

`fly.toml` keeps the machine running (`auto_stop_machines = "off"`) so queued scans aren't lost, forces HTTPS, and health-checks `/api/health`. Chromium needs memory, so the VM is 2 shared CPUs and 2 GB.

## Deploy to Cloud Run (secondary)

This works, but the disk is temporary: **the database is lost on every redeploy or restart**. That's fine for a demo, not for keeping reports.

```bash
REGION=europe-west1
IMAGE=$REGION-docker.pkg.dev/<project>/a11ymend/web
docker build -f apps/web/Dockerfile -t $IMAGE .
docker push $IMAGE
gcloud run deploy a11ymend-web --image $IMAGE --region $REGION \
  --max-instances 1 --min-instances 1 --no-cpu-throttling \
  --cpu 2 --memory 2Gi --concurrency 40 --timeout 60 \
  --set-env-vars CLIENT_IP_HEADER=x-forwarded-for,TRUSTED_PROXY_HOPS=1,DATABASE_PATH=/tmp/a11ymend.db \
  --set-secrets ADMIN_PASSWORD=a11ymend-admin:latest
```

- `--no-cpu-throttling` is required: scans keep running after the `POST` has returned.
- `--max-instances 1` keeps the queue and rate limits in one place.
- Check that the client IP is the **last** entry of `X-Forwarded-For` in your setup. If you add a load balancer in front, raise `TRUSTED_PROXY_HOPS`.

## Docker

```bash
docker build -f apps/web/Dockerfile -t a11ymend-web .
docker run -p 8080:8080 -v a11ymend-data:/data -e CLIENT_IP_HEADER=none -e ADMIN_PASSWORD=dev -e ADMIN_ALLOW_HTTP=1 a11ymend-web
```

The image is based on `mcr.microsoft.com/playwright`. Its tag must match the `playwright` version in `pnpm-lock.yaml`, so update both together. The container starts as root only to fix the volume's ownership, then runs the app as `pwuser`.

## Design rules

Minimal and quiet: mobile-first, four colours per theme, and no gradients, shadows, rounded cards, icons or animation. Text uses Atkinson Hyperlegible Next and code uses Atkinson Hyperlegible Mono. Both are from the Braille Institute, designed so similar characters (I/l/1, O/0) stay distinct for low-vision readers. They're self-hosted from npm (SIL OFL licence), so pages make no third-party requests. Every text colour passes WCAG AA, and [test/contrast.test.ts](test/contrast.test.ts) enforces it. Before merging, CI scans every page of this app with `a11ymend scan --strict --fail-on minor`.
