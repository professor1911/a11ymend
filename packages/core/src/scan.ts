import axe from "axe-core";
import { type Browser, chromium } from "playwright";
import { DEFAULT_TAGS, DISCLAIMER, THIRD_PARTY_SELECTORS } from "./constants";
import { groupIssues, summarize } from "./normalize";
import { errorMessage, scanPage, throwIfAborted } from "./page";
import { resolveTarget } from "./target";
import { type ScanConfig, ScanError, type ScanOptions, type ScanResult } from "./types";
import { VERSION } from "./version";

export { CSP_BLOCKED_MESSAGE } from "./page";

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
  throwIfAborted(options.signal, "launch");
  const ownBrowser = !options.browser;
  const browser = options.browser ?? (await launchBrowser());
  try {
    const page = await scanPage(browser, url, {
      config,
      timeoutMs: options.timeoutMs,
      viewport: options.viewport,
      headers: options.headers,
      signal: options.signal,
    });
    if (page.kind !== "scanned") throw new Error("unreachable: requireHtml is off");
    return {
      schemaVersion: 1,
      tool: toolInfo(),
      target: url.href,
      scannedAt: new Date(started).toISOString(),
      durationMs: Date.now() - started,
      config,
      summary: summarize(page.issues),
      issues: page.issues,
      groups: groupIssues(page.issues),
      needsReview: page.needsReview,
      disclaimer: DISCLAIMER,
    };
  } finally {
    if (ownBrowser) await browser.close().catch(() => {});
  }
}

export function toolInfo(): ScanResult["tool"] {
  return { name: "a11ymend", version: VERSION, axeVersion: axe.version };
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
