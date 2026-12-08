import { readFile } from "node:fs/promises";
import {
  IMPACTS,
  type Impact,
  MAX_CONCURRENCY,
  MAX_DEPTH_LIMIT,
  MAX_PAGES_LIMIT,
  parseUrlList,
  ScanError,
  type ScanResult,
  type SiteScanResult,
  scanSite,
  VERSION,
} from "@a11ymend/core";
import { toMarkdownSummary, writeJsonReport, writeTextFile } from "@a11ymend/report";
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import { formatPageLine, formatSiteSummary, formatSummary, originOf } from "./format";

export const EXIT_OK = 0;
export const EXIT_ISSUES = 1;
export const EXIT_ERROR = 2;

export interface RunIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const defaultIO: RunIO = {
  stdout: (t) => process.stdout.write(t),
  stderr: (t) => process.stderr.write(t),
};

type FailOn = Impact | "none";

/** True if any issue is at or above the threshold. */
export function hasIssuesAtOrAbove(result: Pick<ScanResult, "issues">, threshold: FailOn): boolean {
  if (threshold === "none") return false;
  const min = IMPACTS.indexOf(threshold);
  return result.issues.some((i) => IMPACTS.indexOf(i.impact) >= min);
}

function parseTags(value: string): string[] {
  const tags = value
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tags.length === 0) throw new InvalidArgumentError("Give at least one tag, e.g. wcag2aa");
  return tags;
}

function collect(value: string, previous: string[] = []): string[] {
  const v = value.trim();
  if (!v) throw new InvalidArgumentError('Give a CSS selector, e.g. "#cookie-banner"');
  return [...previous, v];
}

/** "Name: value" -> accumulated header map. */
function collectHeader(value: string, previous: Record<string, string> = {}): Record<string, string> {
  const i = value.indexOf(":");
  const name = i > 0 ? value.slice(0, i).trim() : "";
  if (!name || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) {
    throw new InvalidArgumentError('Use "Name: value", e.g. "Authorization: Basic dXNlcjpwYXNz"');
  }
  return { ...previous, [name]: value.slice(i + 1).trim() };
}

function parseTimeout(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new InvalidArgumentError("Must be a positive number of milliseconds.");
  return n;
}

const intInRange = (min: number, max: number) => (value: string) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new InvalidArgumentError(`Must be a whole number from ${min} to ${max}.`);
  return n;
};

interface ScanCommandOptions {
  output?: string;
  markdown?: string;
  urls?: string;
  sitemap?: string;
  crawl?: boolean;
  maxPages?: number;
  maxDepth?: number;
  concurrency?: number;
  keepQuery?: boolean;
  tags?: string[];
  failOn: FailOn;
  failOnError?: boolean;
  strict?: boolean;
  exclude?: string[];
  ignoreThirdParty?: boolean;
  header?: Record<string, string>;
  timeout?: number;
  quiet?: boolean;
}

/**
 * Run the CLI with the given arguments (without "node" and the script path).
 * Returns the exit code instead of exiting, so it can be tested.
 */
export async function run(argv: string[], io: RunIO = defaultIO): Promise<number> {
  let exitCode = EXIT_OK;

  const program = new Command()
    .name("a11ymend")
    .description(
      [
        "Helps find and fix website accessibility issues.",
        "",
        "Quick start:",
        "  npx playwright install chromium   # once: the browser a11ymend uses",
        "  npx a11ymend scan <url>",
      ].join("\n"),
    )
    .version(VERSION)
    .exitOverride()
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr });

  program
    .command("scan")
    .description("Scan one or more pages (URLs or local HTML files) with axe-core")
    .argument("[targets...]", "http(s) URLs, hostnames, or paths to HTML files")
    .option("-o, --output <file>", "write the full JSON report to this file")
    .option("--markdown <file>", "write a Markdown summary to this file (e.g. for a CI job summary)")
    .option("--urls <file>", "read more targets from a text file, one URL per line (# starts a comment)")
    .option("--sitemap <url>", "read pages from a sitemap.xml or sitemap index")
    .option("--crawl", "follow same-origin links from the start URL (respects robots.txt)")
    .option(
      "--max-pages <n>",
      `most pages to visit when crawling or reading a sitemap (default 20, at most ${MAX_PAGES_LIMIT})`,
      intInRange(1, MAX_PAGES_LIMIT),
    )
    .option(
      "--max-depth <n>",
      `how many links deep to crawl (default 3, at most ${MAX_DEPTH_LIMIT})`,
      intInRange(0, MAX_DEPTH_LIMIT),
    )
    .option(
      "--concurrency <n>",
      `pages scanned at the same time (default 2, at most ${MAX_CONCURRENCY})`,
      intInRange(1, MAX_CONCURRENCY),
    )
    .option("--keep-query", "treat URLs that differ only in the query string as different pages (e.g. ?p=123)")
    .option("--tags <list>", "comma-separated axe-core tags (default: WCAG 2.0–2.2 A/AA)", parseTags)
    .addOption(
      new Option("--fail-on <impact>", "exit with code 1 if any issue is at or above this impact")
        .choices([...IMPACTS, "none"])
        .default("minor"),
    )
    .option("--fail-on-error", "exit with code 2 if any page could not be scanned")
    .option("--strict", "also run best-practice rules (e.g. heading-order, landmarks)")
    .option("--exclude <selector>", "leave elements matching this CSS selector out of the scan (repeatable)", collect)
    .option("--ignore-third-party", "leave out known third-party widgets (map controls, captcha badges)")
    .option(
      "-H, --header <header>",
      'extra HTTP header, "Name: value" (repeatable); sent only to the origins you list, never to other sites',
      collectHeader,
    )
    .option("--timeout <ms>", "page load timeout in milliseconds", parseTimeout)
    .option("-q, --quiet", "only print errors")
    .addHelpText(
      "after",
      [
        "",
        "Examples:",
        "  npx a11ymend scan https://example.com",
        "  npx a11ymend scan https://example.com --output report.json --strict",
        "  npx a11ymend scan ./dist/index.html --fail-on serious",
        "  npx a11ymend scan https://example.com/ https://example.com/pricing",
        "  npx a11ymend scan https://example.com --crawl --max-pages 50",
        "  npx a11ymend scan --sitemap https://example.com/sitemap.xml --markdown summary.md",
        "",
        "Exit codes: 0 = no issues at or above --fail-on, 1 = issues found,",
        "2 = the scan could not run (every page failed; with --fail-on-error, any page failed).",
      ].join("\n"),
    )
    .exitOverride()
    .action(async (args: string[], opts: ScanCommandOptions) => {
      exitCode = await runScan(args, opts, io);
    });

  try {
    await program.parseAsync(argv, { from: "user" });
    return exitCode;
  } catch (err) {
    if (err instanceof CommanderError) {
      // --help and --version are not errors.
      return err.exitCode === 0 ? EXIT_OK : EXIT_ERROR;
    }
    if (err instanceof ScanError) {
      io.stderr(`Error (${err.code}): ${err.message}\n`);
      return EXIT_ERROR;
    }
    io.stderr(`Unexpected error: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
    return EXIT_ERROR;
  }
}

async function runScan(args: string[], opts: ScanCommandOptions, io: RunIO): Promise<number> {
  const targets = [...args];
  if (opts.urls) {
    let text: string;
    try {
      text = await readFile(opts.urls, "utf8");
    } catch (err) {
      io.stderr(
        `Error: could not read --urls file ${opts.urls}: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      return EXIT_ERROR;
    }
    targets.push(...parseUrlList(text));
  }
  if (targets.length === 0 && !opts.sitemap) {
    io.stderr("Error: give at least one URL or file to scan, or use --urls or --sitemap.\n");
    return EXIT_ERROR;
  }

  // One page given and nothing to discover: same output as a single-page scan.
  const single = targets.length === 1 && !opts.crawl && !opts.sitemap;
  let origin: string | undefined;
  if (!single && !opts.quiet) {
    const how = opts.crawl ? "crawling from" : opts.sitemap ? "reading the sitemap" : "scanning";
    const what = opts.crawl || !opts.sitemap ? (targets[0] ?? "") : opts.sitemap;
    io.stdout(`${how === "scanning" ? `Scanning ${targets.length} pages` : `a11ymend: ${how} ${what}`}…\n`);
  }

  const result: SiteScanResult = await scanSite(targets, {
    tags: opts.tags,
    strict: opts.strict,
    exclude: opts.exclude,
    ignoreThirdParty: opts.ignoreThirdParty,
    headers: opts.header,
    timeoutMs: opts.timeout,
    sitemap: opts.sitemap,
    crawl: opts.crawl,
    maxPages: opts.maxPages,
    maxDepth: opts.maxDepth,
    concurrency: opts.concurrency,
    keepQuery: opts.keepQuery,
    onPage: (page) => {
      origin ??= originOf(page.url);
      if (!single && !opts.quiet) io.stdout(`${formatPageLine(page, origin)}\n`);
    },
  });

  if (opts.output) {
    const path = await writeJsonReport(result, opts.output);
    if (!opts.quiet) io.stdout(`${single ? "" : "\n"}JSON report written to ${path}\n${single ? "\n" : ""}`);
  }
  if (opts.markdown) {
    const path = await writeTextFile(opts.markdown, toMarkdownSummary(result));
    if (!opts.quiet) io.stdout(`Markdown summary written to ${path}\n${single ? "\n" : ""}`);
  }

  const s = result.site.summary;
  if (single) {
    const page = result.pages[0];
    if (page?.status === "failed") {
      io.stderr(`Error (${page.error?.code ?? "SCAN_FAILED"}): ${page.error?.message ?? "unknown error"}\n`);
      return EXIT_ERROR;
    }
    if (page?.status === "skipped") {
      io.stderr(`Error (NO_PAGES): ${page.url} was not scanned: ${page.skippedReason ?? ""}\n`);
      return EXIT_ERROR;
    }
    if (!opts.quiet) io.stdout(`${formatSummary(result)}\n`);
  } else if (!opts.quiet) {
    io.stdout(`\n${formatSiteSummary(result)}\n`);
  }

  if (s.pagesScanned === 0) {
    if (!single) io.stderr("Error (NO_PAGES): no page could be scanned.\n");
    return EXIT_ERROR;
  }
  if (opts.failOnError && s.pagesFailed > 0) {
    io.stderr(`Error: ${s.pagesFailed} page(s) could not be scanned (--fail-on-error).\n`);
    return EXIT_ERROR;
  }
  return hasIssuesAtOrAbove(result, opts.failOn) ? EXIT_ISSUES : EXIT_OK;
}
