import type { Browser } from "playwright";
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_PAGES,
  DISCLAIMER,
  MAX_CONCURRENCY,
  MAX_DEPTH_LIMIT,
  MAX_PAGES_LIMIT,
  USER_AGENT,
} from "../constants";
import { groupIssues, sortIssues, summarize } from "../normalize";
import { errorMessage, scanPage, throwIfAborted } from "../page";
import { launchBrowser, resolveConfig, toolInfo } from "../scan";
import { resolveTarget } from "../target";
import {
  type Issue,
  type PageResult,
  ScanError,
  type ScanErrorCode,
  type ScanSummary,
  type SiteScanOptions,
  type SiteScanResult,
} from "../types";
import type { FetchTextOptions } from "./fetch";
import { fetchText } from "./fetch";
import { siteGroups, siteSummary } from "./merge";
import { ALLOW_ALL, parseRobots, type RobotsRules } from "./robots";
import { readSitemap } from "./sitemap";
import { cleanUrl, linkSkipReason, pageIdentity } from "./urls";

interface Job {
  index: number;
  /** A resolved URL, or the input as given when it could not be resolved. */
  url: URL | undefined;
  input: string;
  depth: number;
  foundOn?: string;
  /** Explicit targets may redirect to another origin; discovered pages may not. */
  explicit: boolean;
}

const EMPTY_SUMMARY = (): ScanSummary => ({
  total: 0,
  byImpact: { minor: 0, moderate: 0, serious: 0, critical: 0 },
  byRule: {},
});

function checkRange(name: string, value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ScanError("INVALID_OPTION", `${name} must be a whole number from ${min} to ${max} (got ${value}).`);
  }
  return value;
}

/**
 * Scan several pages: the given targets, pages from a sitemap, and (with `crawl`) pages linked
 * from them on the same origin. One browser is shared; each page gets its own context. A page that
 * fails is recorded in `pages` and the run goes on.
 *
 * @param targets URLs, hostnames or local HTML files. May be empty when `sitemap` is given.
 * @example
 * const result = await scanSite(["https://example.com"], { crawl: true, maxPages: 10 });
 * for (const g of result.site.groups) console.log(g.ruleId, g.pageCount);
 */
export async function scanSite(targets: string[], options: SiteScanOptions = {}): Promise<SiteScanResult> {
  const started = Date.now();
  const config = resolveConfig(options);
  const crawl = options.crawl ?? false;
  const keepQuery = options.keepQuery ?? false;
  const discovering = crawl || Boolean(options.sitemap);
  const maxPages = checkRange("maxPages", options.maxPages, 1, MAX_PAGES_LIMIT, DEFAULT_MAX_PAGES);
  const maxDepth = checkRange("maxDepth", options.maxDepth, 0, MAX_DEPTH_LIMIT, DEFAULT_MAX_DEPTH);
  const concurrency = checkRange("concurrency", options.concurrency, 1, MAX_CONCURRENCY, DEFAULT_CONCURRENCY);
  const { signal } = options;
  const notes: string[] = [];

  let sitemapUrl: URL | undefined;
  if (options.sitemap) {
    try {
      sitemapUrl = new URL(options.sitemap);
    } catch (cause) {
      throw new ScanError("INVALID_TARGET", `Not a valid sitemap URL: ${options.sitemap}`, { cause });
    }
    if (sitemapUrl.protocol !== "http:" && sitemapUrl.protocol !== "https:") {
      throw new ScanError("INVALID_TARGET", `The sitemap must be an http(s) URL: ${options.sitemap}`);
    }
  }
  if (targets.length === 0 && !sitemapUrl) {
    throw new ScanError("INVALID_TARGET", "No pages to scan. Give a URL or file, a URL list, or a sitemap.");
  }

  // Explicit targets, deduplicated (query kept: the user typed them).
  const jobs: Job[] = [];
  const seen = new Set<string>();
  const explicitOrigins = new Set<string>();
  for (const input of targets) {
    let url: URL | undefined;
    try {
      url = resolveTarget(input);
    } catch {
      url = undefined;
    }
    if (url) {
      url = url.protocol === "file:" ? url : cleanUrl(url);
      const id = url.protocol === "file:" ? url.href : pageIdentity(url, true);
      if (seen.has(id)) continue;
      seen.add(id);
      seen.add(pageIdentity(url, keepQuery));
      if (url.protocol !== "file:") explicitOrigins.add(url.origin);
    }
    jobs.push({ index: jobs.length, url, input, depth: 0, explicit: true });
  }
  if (sitemapUrl) explicitOrigins.add(sitemapUrl.origin);
  if (crawl && ![...jobs].some((j) => j.url && j.url.protocol !== "file:")) {
    throw new ScanError("INVALID_TARGET", "--crawl needs an http(s) start URL. Local files can't be crawled.");
  }

  // Never more than MAX_PAGES_LIMIT; when discovering, maxPages counts the start pages too.
  const budget = Math.min(MAX_PAGES_LIMIT, discovering ? Math.max(maxPages, jobs.length) : jobs.length);
  if (jobs.length > budget) {
    notes.push(`Only the first ${budget} of ${jobs.length} given pages were scanned (limit ${MAX_PAGES_LIMIT}).`);
    jobs.length = budget;
  }

  // Headers go only to origins the user named, never to other origins or redirects.
  const headerOrigins: ReadonlySet<string> = explicitOrigins;
  const fetchOptions: FetchTextOptions = {
    userAgent: USER_AGENT,
    headers: options.headers,
    headerOrigins,
    timeoutMs: 15_000,
    maxBytes: 10 * 1024 * 1024,
    signal,
  };

  const robotsCache = new Map<string, Promise<RobotsRules>>();
  const robotsFor = (origin: string): Promise<RobotsRules> => {
    let rules = robotsCache.get(origin);
    if (!rules) {
      rules = fetchText(new URL("/robots.txt", origin), { ...fetchOptions, maxBytes: 512 * 1024 }).then(
        (res) => (res.status >= 200 && res.status < 300 ? parseRobots(res.text) : ALLOW_ALL),
        (err) => {
          notes.push(`Could not read ${origin}/robots.txt (${errorMessage(err)}); treated as allowing everything.`);
          return ALLOW_ALL;
        },
      );
      robotsCache.set(origin, rules);
    }
    return rules;
  };

  let robotsSkipped = 0;
  let linksSkipped = 0;
  let budgetReached = false;
  /** Add a discovered page, if it is new, safe, allowed and within the budget. */
  const discover = async (raw: URL, depth: number, foundOn?: string): Promise<boolean> => {
    if (linkSkipReason(raw)) {
      linksSkipped++;
      return false;
    }
    const url = cleanUrl(raw);
    const id = pageIdentity(url, keepQuery);
    if (seen.has(id)) return false;
    seen.add(id);
    const robots = await robotsFor(url.origin);
    if (!robots.isAllowed(url.pathname + url.search)) {
      robotsSkipped++;
      return false;
    }
    if (jobs.length >= budget) {
      budgetReached = true;
      return false;
    }
    jobs.push({ index: jobs.length, url, input: url.href, depth, explicit: false, ...(foundOn ? { foundOn } : {}) });
    return true;
  };

  let step: "discover" | "launch" = "discover";
  throwIfAborted(signal, step);
  if (sitemapUrl) {
    const robots = await robotsFor(sitemapUrl.origin);
    try {
      const read = await readSitemap(sitemapUrl, {
        fetch: fetchOptions,
        limit: Math.max(0, budget - jobs.length) + 1,
        accept: (u) => {
          if (linkSkipReason(u)) return false;
          const clean = cleanUrl(u);
          if (seen.has(pageIdentity(clean, keepQuery))) return false;
          return robots.isAllowed(clean.pathname + clean.search);
        },
      });
      notes.push(...read.notes);
      for (const url of read.urls) await discover(url, 0);
    } catch (cause) {
      throwIfAborted(signal, step);
      const message = errorMessage(cause);
      if (jobs.length === 0) throw new ScanError("SITEMAP_FAILED", message, { cause, step });
      notes.push(message);
    }
  }

  step = "launch";
  throwIfAborted(signal, step);
  const ownBrowser = !options.browser;
  const browser: Browser = options.browser ?? (await launchBrowser());
  const crawlOrigins = new Set(explicitOrigins);
  const results: PageResult[] = [];

  const visit = async (job: Job): Promise<void> => {
    const pageStarted = Date.now();
    const base = {
      url: job.url?.href ?? job.input,
      depth: job.depth,
      ...(job.foundOn ? { foundOn: job.foundOn } : {}),
      summary: EMPTY_SUMMARY(),
      issues: [] as Issue[],
      groups: [],
      needsReview: [] as Issue[],
    };
    let result: PageResult;
    if (!job.url) {
      let error: { code: ScanErrorCode; message: string } = { code: "INVALID_TARGET", message: job.input };
      try {
        resolveTarget(job.input);
      } catch (err) {
        if (err instanceof ScanError) error = { code: err.code, message: err.message };
      }
      result = { ...base, status: "failed", durationMs: 0, error };
    } else {
      try {
        const page = await scanPage(browser, job.url, {
          config,
          timeoutMs: options.timeoutMs,
          viewport: options.viewport,
          headers: options.headers,
          headerOrigins,
          signal,
          collectLinks: crawl && job.depth < maxDepth,
          requireHtml: true,
          keyWithQuery: keepQuery,
        });
        const finalUrl = new URL(page.finalUrl);
        const redirected = page.finalUrl !== job.url.href ? { finalUrl: page.finalUrl } : {};
        const offSite = job.url.protocol !== "file:" && finalUrl.origin !== job.url.origin;
        if (page.kind === "skipped") {
          result = { ...base, ...redirected, status: "skipped", durationMs: Date.now() - pageStarted };
          result.skippedReason = page.reason;
        } else if (offSite && !job.explicit) {
          result = { ...base, ...redirected, status: "skipped", durationMs: Date.now() - pageStarted };
          result.skippedReason = `redirected to another site (${finalUrl.origin})`;
        } else {
          const pageUrl = base.url;
          const issues = page.issues.map((i) => ({ ...i, page: pageUrl }));
          result = {
            ...base,
            ...redirected,
            status: "scanned",
            durationMs: Date.now() - pageStarted,
            summary: summarize(issues),
            issues,
            groups: groupIssues(issues),
            needsReview: page.needsReview.map((i) => ({ ...i, page: pageUrl })),
          };
          if (job.explicit && offSite) crawlOrigins.add(finalUrl.origin);
          if (crawl && job.depth < maxDepth && !signal?.aborted) {
            for (const href of page.links) {
              let link: URL;
              try {
                link = new URL(href);
              } catch {
                continue;
              }
              if (!crawlOrigins.has(link.origin)) continue;
              await discover(link, job.depth + 1, base.url);
            }
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        const e =
          err instanceof ScanError
            ? { code: err.code, ...(err.step ? { step: err.step } : {}), message: err.message }
            : { code: "SCAN_FAILED" as const, message: errorMessage(err) };
        result = { ...base, status: "failed", durationMs: Date.now() - pageStarted, error: e };
      }
    }
    results[job.index] = result;
    options.onPage?.(result);
  };

  try {
    await runPool(jobs, concurrency, visit);
  } finally {
    if (ownBrowser) await browser.close().catch(() => {});
  }
  throwIfAborted(signal, "navigate");

  if (budgetReached) {
    notes.push(`Stopped at ${budget} pages (maxPages ${maxPages}${budget === MAX_PAGES_LIMIT ? ", hard limit" : ""}).`);
  }
  if (robotsSkipped) notes.push(`Left out ${robotsSkipped} page(s) that robots.txt asks crawlers not to visit.`);
  if (linksSkipped) {
    notes.push(`Left out ${linksSkipped} link(s) to files, sign-in/sign-out or data-changing pages.`);
  }

  const pages = results.filter(Boolean);
  const scanned = pages.filter((p) => p.status === "scanned");
  const issues = sortIssues(scanned.flatMap((p) => p.issues));
  const needsReview = scanned.flatMap((p) => p.needsReview);
  return {
    schemaVersion: 2,
    tool: toolInfo(),
    target: pages[0]?.url ?? sitemapUrl?.href ?? "",
    scannedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    config,
    summary: summarize(issues),
    issues,
    groups: groupIssues(issues),
    needsReview,
    pages,
    site: {
      summary: siteSummary(pages),
      groups: siteGroups(pages),
      discovery: {
        targets: [...targets],
        ...(sitemapUrl ? { sitemap: sitemapUrl.href } : {}),
        crawl,
        maxPages,
        maxDepth,
        keepQuery,
        concurrency,
      },
      notes,
    },
    disclaimer: DISCLAIMER,
  };
}

/**
 * Run `worker` over `items` with at most `limit` at a time. Items added to the array while it
 * runs (discovered links) are picked up too. Stops taking new items after the first rejection.
 */
async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failure: unknown;
  let failed = false;
  const lane = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const item = items[next++] as T;
      try {
        await worker(item);
      } catch (err) {
        if (!failed) failure = err;
        failed = true;
      }
    }
  };
  // Lanes that find the queue empty end early; restart them while others are still adding work.
  const running = new Set<Promise<void>>();
  const fill = () => {
    while (running.size < limit && next < items.length && !failed) {
      const p: Promise<void> = lane().finally(() => {
        running.delete(p);
      });
      running.add(p);
    }
  };
  fill();
  while (running.size) {
    await Promise.race(running);
    fill();
  }
  if (failed) throw failure;
}
