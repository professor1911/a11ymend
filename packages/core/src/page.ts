import type { AxeResults, RunOptions } from "axe-core";
import axe from "axe-core";
import type { Browser, BrowserContext, Page } from "playwright";
import { DEFAULT_TIMEOUT_MS, DEFAULT_VIEWPORT, USER_AGENT } from "./constants";
import { addImageFixHints } from "./fixhints";
import { type HeaderRouting, routeHeaders } from "./headers";
import { toIssues } from "./normalize";
import { pageKey } from "./target";
import { type Issue, type ScanConfig, ScanError, type ScanStep } from "./types";

/** Options for scanning one page in an existing browser. Internal: use scan() or scanSite(). */
export interface PageScanOptions {
  config: ScanConfig;
  timeoutMs?: number;
  viewport?: { width: number; height: number };
  headers?: Record<string, string>;
  /** Origins that get `headers`. Defaults to the page's own origin. */
  headerOrigins?: ReadonlySet<string>;
  signal?: AbortSignal;
  /** Also return the page's links (absolute URLs, main frame only). */
  collectLinks?: boolean;
  /** Skip responses that are not HTML instead of scanning them. */
  requireHtml?: boolean;
  /** Include the query string in fingerprints, so `?p=1` and `?p=2` stay apart. */
  keyWithQuery?: boolean;
}

export type PageScan =
  | { kind: "scanned"; finalUrl: string; issues: Issue[]; needsReview: Issue[]; links: string[] }
  | { kind: "skipped"; finalUrl: string; reason: string };

/** Most links read from one page. */
const MAX_LINKS = 2000;
/** Same-origin redirects followed by navigating again (see routeHeaders). */
const MAX_RENAVIGATIONS = 5;

/** Load one page in a new context on `browser` and run axe-core on it. */
export async function scanPage(browser: Browser, url: URL, options: PageScanOptions): Promise<PageScan> {
  const { config, signal } = options;
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let step: ScanStep = "launch";
  let context: BrowserContext | undefined;
  // Aborting closes the context, which makes any pending page call reject straight away.
  // One shared promise, so cleanup waits for a close that the abort already started.
  let closing: Promise<void> | undefined;
  const closeContext = () => {
    if (context) closing ??= context.close().catch(() => {});
    return closing ?? Promise.resolve();
  };
  const onAbort = () => void closeContext();
  throwIfAborted(signal, step);
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const headers = options.headers && Object.keys(options.headers).length > 0 ? options.headers : undefined;
    // bypassCSP: pages with a strict Content-Security-Policy would otherwise block the checker.
    context = await browser.newContext({
      bypassCSP: true,
      userAgent: USER_AGENT,
      viewport: options.viewport ?? DEFAULT_VIEWPORT,
      // Service workers would fetch without going through the header router.
      ...(headers ? { serviceWorkers: "block" as const } : {}),
    });
    let routing: HeaderRouting | undefined;
    if (headers) {
      routing = await routeHeaders(context, headers, options.headerOrigins ?? new Set([url.origin]));
    }
    throwIfAborted(signal, step);
    const page = await context.newPage();

    step = "navigate";
    let target = url.href;
    let response: Awaited<ReturnType<typeof page.goto>> = null;
    for (let i = 0; i <= MAX_RENAVIGATIONS; i++) {
      try {
        response = await page.goto(target, { waitUntil: "load", timeout });
      } catch (cause) {
        throwIfAborted(signal, step);
        throw new ScanError("NAVIGATION_FAILED", `Could not load ${url.href}: ${errorMessage(cause)}`, {
          cause,
          step,
        });
      }
      const next = routing?.takeRedirect();
      if (!next) break;
      target = next;
    }
    if (response && response.status() >= 400) {
      throw new ScanError(
        "NAVIGATION_FAILED",
        `Could not load ${url.href}: HTTP ${response.status()}${response.statusText() ? ` ${response.statusText()}` : ""}`,
        { step },
      );
    }
    const finalUrl = page.url();
    if (options.requireHtml && response) {
      const type = (response.headers()["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (type && type !== "text/html" && type !== "application/xhtml+xml") {
        return { kind: "skipped", finalUrl, reason: `not an HTML page (${type})` };
      }
    }

    step = "axe-run";
    // Plain, serializable values only: they are passed into the page.
    const axeContext: { include?: string[]; exclude?: string[] } = {};
    if (config.include.length) axeContext.include = config.include;
    if (config.exclude.length) axeContext.exclude = config.exclude;
    const runOptions = {
      runOnly: { type: "tag", values: config.tags },
      resultTypes: ["violations", "incomplete"],
    } satisfies RunOptions;

    const key = pageKey(url, { withQuery: options.keyWithQuery });
    let results: AxeResults;
    let issues: Issue[];
    let links: string[] = [];
    await injectAxe(page, url);
    try {
      // Typed as unknown inside the page: Playwright's serialization types can't handle AxeResults.
      results = (await page.evaluate(
        ({ ctx, opts }) => {
          const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<unknown> } };
          const hasContext = Object.keys(ctx).length > 0;
          return w.axe.run(hasContext ? ctx : document, opts);
        },
        { ctx: axeContext, opts: runOptions },
      )) as AxeResults;
      issues = await addImageFixHints(page, toIssues(results.violations, key));
      if (options.collectLinks) links = await readLinks(page);
    } catch (cause) {
      throwIfAborted(signal, step);
      throw new ScanError("SCAN_FAILED", `axe-core failed on ${url.href}: ${errorMessage(cause)}`, { cause, step });
    }
    return { kind: "scanned", finalUrl, issues, needsReview: toIssues(results.incomplete, key), links };
  } catch (err) {
    throwIfAborted(signal, step);
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await closeContext();
  }
}

/** Absolute URLs of the main frame's links, skipping download links. */
async function readLinks(page: Page): Promise<string[]> {
  return page.evaluate((max) => {
    const out: string[] = [];
    for (const a of Array.from(document.querySelectorAll("a[href], area[href]"))) {
      if (a.hasAttribute("download")) continue;
      const href = (a as HTMLAnchorElement | HTMLAreaElement).href;
      if (href) out.push(href);
      if (out.length >= max) break;
    }
    return out;
  }, MAX_LINKS);
}

/** Shown when a site's Content-Security-Policy stops axe-core from loading. */
export const CSP_BLOCKED_MESSAGE = "The site's security policy blocked the accessibility checker.";

/**
 * Load axe-core into every frame of the page.
 *
 * frame.evaluate() runs through the browser's debugging protocol, not as a <script> in the page, so a
 * strict Content-Security-Policy (no 'unsafe-inline'/'unsafe-eval') doesn't block it. Together with
 * bypassCSP on the context, this covers sites like github.com. The main frame must succeed; child
 * frames are best effort (they may be cross-origin, detached, or still loading).
 */
async function injectAxe(page: Page, url: URL): Promise<void> {
  // Trailing "void 0" so nothing large is serialized back.
  const source = `${axe.source}
;void 0;`;
  try {
    await page.mainFrame().evaluate(source);
  } catch (cause) {
    const msg = errorMessage(cause);
    const blocked = /Content Security Policy|CSP|unsafe-eval|unsafe-inline/i.test(msg);
    throw new ScanError(
      "SCAN_FAILED",
      blocked ? `${CSP_BLOCKED_MESSAGE} (${url.href})` : `Could not load axe-core on ${url.href}: ${msg}`,
      { cause, step: "axe-run" },
    );
  }
  const children = page.frames().filter((f) => f !== page.mainFrame() && !f.isDetached());
  await Promise.all(children.map((f) => f.evaluate(source).catch(() => undefined)));
}

export function throwIfAborted(signal: AbortSignal | undefined, step: ScanStep): void {
  if (!signal?.aborted) return;
  const reason = signal.reason instanceof Error ? signal.reason.message : String(signal.reason ?? "aborted");
  throw new ScanError("ABORTED", `Scan stopped during ${step}: ${reason}`, { cause: signal.reason, step });
}

export function errorMessage(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).split("\n")[0] ?? "";
}
