import { IMPACTS, type Impact, ScanError, type ScanResult, scan, VERSION } from "@a11ymend/core";
import { writeJsonReport } from "@a11ymend/report";
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import { formatSummary } from "./format";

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
export function hasIssuesAtOrAbove(result: ScanResult, threshold: FailOn): boolean {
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
    .description("Scan a URL or a local HTML file with axe-core")
    .argument("<target>", "http(s) URL, hostname, or path to an HTML file")
    .option("-o, --output <file>", "write the full JSON report to this file")
    .option("--tags <list>", "comma-separated axe-core tags (default: WCAG 2.0–2.2 A/AA)", parseTags)
    .addOption(
      new Option("--fail-on <impact>", "exit with code 1 if any issue is at or above this impact")
        .choices([...IMPACTS, "none"])
        .default("minor"),
    )
    .option("--strict", "also run best-practice rules (e.g. heading-order, landmarks)")
    .option("--exclude <selector>", "leave elements matching this CSS selector out of the scan (repeatable)", collect)
    .option("--ignore-third-party", "leave out known third-party widgets (map controls, captcha badges)")
    .option("-H, --header <header>", 'extra HTTP header for every request, "Name: value" (repeatable)', collectHeader)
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
        "",
        "Exit codes: 0 = no issues at or above --fail-on, 1 = issues found, 2 = the scan could not run.",
      ].join("\n"),
    )
    .exitOverride()
    .action(
      async (
        target: string,
        opts: {
          output?: string;
          tags?: string[];
          failOn: FailOn;
          strict?: boolean;
          exclude?: string[];
          ignoreThirdParty?: boolean;
          header?: Record<string, string>;
          timeout?: number;
          quiet?: boolean;
        },
      ) => {
        const result = await scan(target, {
          tags: opts.tags,
          strict: opts.strict,
          exclude: opts.exclude,
          ignoreThirdParty: opts.ignoreThirdParty,
          headers: opts.header,
          timeoutMs: opts.timeout,
        });
        if (opts.output) {
          const path = await writeJsonReport(result, opts.output);
          if (!opts.quiet) io.stdout(`JSON report written to ${path}\n\n`);
        }
        if (!opts.quiet) io.stdout(`${formatSummary(result)}\n`);
        exitCode = hasIssuesAtOrAbove(result, opts.failOn) ? EXIT_ISSUES : EXIT_OK;
      },
    );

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
