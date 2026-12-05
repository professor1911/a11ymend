import type { AxeResults, RunOptions } from "axe-core";
import axe from "axe-core";
import { type Browser, type BrowserContext, chromium } from "playwright";
import { DEFAULT_TAGS, DEFAULT_TIMEOUT_MS, DEFAULT_VIEWPORT, DISCLAIMER, THIRD_PARTY_SELECTORS } from "./constants";
import { addImageFixHints } from "./fixhints";
import { groupIssues, summarize, toIssues } from "./normalize";
import { pageKey, resolveTarget } from "./target";
import { type Issue, type ScanConfig, ScanError, type ScanOptions, type ScanResult, type ScanStep } from "./types";
import { VERSION } from "./version";

/**
 * Scan one page for accessibility issues.
 *
 * @param target An http(s) URL, a bare hostname, or a path to a local HTML file.
 * @example
 * const result = await scan("https://example.com");
 * console.log(result.summary.total);
 */
export async function scan(target: string, options: ScanOptions = {}): Promise<ScanResult> {
  const started = Date.now();
  const url = resolveTarget(target);
  const config = resolveConfig(options);
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const { signal } = options;
  let step: ScanStep = "launch";

  throwIfAborted(signal, step);
  const ownBrowser = !options.browser;
  const browser = options.browser ?? (await launchBrowser());
  let context: BrowserContext | undefined;
  // Aborting closes the context, which makes any pending page call reject straight away.
  // One shared promise, so cleanup waits for a close that the abort already started.
  let closing: Promise<void> | undefined;
  const closeContext = () => {
    if (context) closing ??= context.close().catch(() => {});
    return closing ?? Promise.resolve();
  };
  const onAbort = () => void closeContext();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    context = await browser.newContext({
      viewport: options.viewport ?? DEFAULT_VIEWPORT,
      ...(options.headers ? { extraHTTPHeaders: options.headers } : {}),
    });
    throwIfAborted(signal, step);
    const page = await context.newPage();

    step = "navigate";
    let response: Awaited<ReturnType<typeof page.goto>>;
    try {
      response = await page.goto(url.href, { waitUntil: "load", timeout });
    } catch (cause) {
      throwIfAborted(signal, step);
      throw new ScanError("NAVIGATION_FAILED", `Could not load ${url.href}: ${errorMessage(cause)}`, { cause, step });
    }
    if (response && response.status() >= 400) {
      throw new ScanError(
        "NAVIGATION_FAILED",
        `Could not load ${url.href}: HTTP ${response.status()}${response.statusText() ? ` ${response.statusText()}` : ""}`,
        { step },
      );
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

    let results: AxeResults;
    let issues: Issue[];
    try {
      await page.addScriptTag({ content: axe.source });
      // Typed as unknown inside the page: Playwright's serialization types can't handle AxeResults.
      results = (await page.evaluate(
        ({ ctx, opts }) => {
          const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<unknown> } };
          const hasContext = Object.keys(ctx).length > 0;
          return w.axe.run(hasContext ? ctx : document, opts);
        },
        { ctx: axeContext, opts: runOptions },
      )) as AxeResults;
      issues = await addImageFixHints(page, toIssues(results.violations, pageKey(url)));
    } catch (cause) {
      throwIfAborted(signal, step);
      throw new ScanError("SCAN_FAILED", `axe-core failed on ${url.href}: ${errorMessage(cause)}`, { cause, step });
    }

    return {
      schemaVersion: 1,
      tool: { name: "a11ymend", version: VERSION, axeVersion: axe.version },
      target: url.href,
      scannedAt: new Date(started).toISOString(),
      durationMs: Date.now() - started,
      config,
      summary: summarize(issues),
      issues,
      groups: groupIssues(issues),
      needsReview: toIssues(results.incomplete, pageKey(url)),
      disclaimer: DISCLAIMER,
    };
  } catch (err) {
    throwIfAborted(signal, step);
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await closeContext();
    if (ownBrowser) await browser.close().catch(() => {});
  }
}

function throwIfAborted(signal: AbortSignal | undefined, step: ScanStep): void {
  if (!signal?.aborted) return;
  const reason = signal.reason instanceof Error ? signal.reason.message : String(signal.reason ?? "aborted");
  throw new ScanError("ABORTED", `Scan stopped during ${step}: ${reason}`, { cause: signal.reason, step });
}

/** Fill in defaults and expand `strict` / `ignoreThirdParty` into concrete tags and selectors. */
export function resolveConfig(options: ScanOptions = {}): ScanConfig {
  const strict = options.strict ?? false;
  const ignoreThirdParty = options.ignoreThirdParty ?? false;
  const tags = [...(options.tags?.length ? options.tags : DEFAULT_TAGS)];
  if (strict && !tags.includes("best-practice")) tags.push("best-practice");
  const exclude = [...new Set([...(options.exclude ?? []), ...(ignoreThirdParty ? THIRD_PARTY_SELECTORS : [])])];
  return { tags, include: [...(options.include ?? [])], exclude, strict, ignoreThirdParty };
}

/** Launch headless Chromium, with a clear error if the browser is not installed. */
export async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch (cause) {
    const msg = errorMessage(cause);
    if (/Executable doesn't exist|playwright install/i.test(msg)) {
      throw new ScanError(
        "BROWSER_NOT_INSTALLED",
        "Chromium for Playwright is not installed. Run: npx playwright install chromium",
        { cause, step: "launch" },
      );
    }
    throw new ScanError("SCAN_FAILED", `Could not start the browser: ${msg}`, { cause, step: "launch" });
  }
}

function errorMessage(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).split("\n")[0] ?? "";
}
