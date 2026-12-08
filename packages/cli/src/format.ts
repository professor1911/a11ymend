import {
  type Impact,
  type PageResult,
  type ScanResult,
  type SiteScanResult,
  THIRD_PARTY_SELECTORS,
} from "@a11ymend/core";
import { fixList } from "@a11ymend/report";
import pc from "picocolors";

const impactColor: Record<Impact, (s: string) => string> = {
  critical: (s) => pc.bold(pc.red(s)),
  serious: pc.red,
  moderate: pc.yellow,
  minor: pc.dim,
};

const FIX_LABEL: Record<string, string> = {
  "mark-decorative": 'likely decorative → alt=""',
  "describe-image": "needs alt text that describes the image",
};
const MAX_PATTERNS = 3;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The fields single-page output needs; both result versions have them. */
type ResultLike = Omit<ScanResult, "schemaVersion">;

/** Human-readable summary for the terminal. Repeated issues are shown once per group. */
export function formatSummary(result: ResultLike, maxGroups = 20): string {
  const { summary } = result;
  const lines: string[] = [];
  lines.push(`${pc.bold("a11ymend")} scanned ${pc.cyan(result.target)} in ${result.durationMs} ms`);
  lines.push(...formatConfig(result), "");

  if (summary.total === 0) {
    lines.push(pc.green("No automatically detectable issues found for the selected rules."));
  } else {
    const parts = (["critical", "serious", "moderate", "minor"] as const)
      .filter((i) => summary.byImpact[i] > 0)
      .map((i) => impactColor[i](`${summary.byImpact[i]} ${i}`));
    lines.push(
      `${pc.bold(plural(summary.total, "issue"))} in ${plural(result.groups.length, "group")}: ${parts.join(", ")}`,
    );
    lines.push("");

    lines.push(...formatGroups(result, maxGroups));
  }

  if (result.needsReview.length > 0) {
    lines.push("");
    lines.push(
      pc.yellow(`${plural(result.needsReview.length, "item")} need manual review (see "needsReview" in JSON output).`),
    );
  }
  lines.push("");
  lines.push(pc.dim(result.disclaimer));
  return lines.join("\n");
}

function formatPatterns(patterns: { pattern: string; count: number }[], indent: string): string[] {
  const lines = patterns.slice(0, MAX_PATTERNS).map((p) => `${indent}${`${p.count}×`.padStart(4)} ${p.pattern}`);
  if (patterns.length > MAX_PATTERNS) {
    lines.push(pc.dim(`${indent}     …and ${plural(patterns.length - MAX_PATTERNS, "more pattern")}`));
  }
  return lines;
}

/** One header per rule; fix-type groups (e.g. decorative vs. content images) as sub-lines; element patterns below. */
function formatGroups(result: ResultLike, maxGroups: number): string[] {
  const lines: string[] = [];
  const shown = result.groups.slice(0, maxGroups);
  const indent = " ".repeat(11);
  for (const [i, g] of shown.entries()) {
    if (shown[i - 1]?.ruleId !== g.ruleId) {
      const total = result.summary.byRule[g.ruleId] ?? g.count;
      lines.push(
        `  ${impactColor[g.impact](g.impact.padEnd(8))} ${pc.bold(g.ruleId)} ×${total}  ${pc.dim(g.description)}`,
      );
    }
    if (g.fixType === g.ruleId) {
      lines.push(...formatPatterns(g.patterns, indent));
    } else {
      lines.push(`${indent}${`${g.count}×`.padStart(4)} ${pc.cyan(FIX_LABEL[g.fixType] ?? g.fixType)}`);
      lines.push(...formatPatterns(g.patterns, `${indent}     `).map((l) => pc.dim(l)));
    }
  }
  if (result.groups.length > maxGroups) {
    lines.push(pc.dim(`  …and ${plural(result.groups.length - maxGroups, "more group")} (see JSON output)`));
  }
  return lines;
}

function formatConfig(result: ResultLike): string[] {
  const { config } = result;
  const lines = [
    pc.dim(`Rules: ${config.tags.join(", ")}${config.strict ? " (strict: includes best practices)" : ""}`),
  ];
  const custom = config.exclude.filter((s) => !(config.ignoreThirdParty && THIRD_PARTY_SELECTORS.includes(s)));
  if (custom.length) lines.push(pc.dim(`Excluded: ${custom.join(", ")}`));
  if (config.ignoreThirdParty) {
    lines.push(pc.dim("Known third-party widgets were left out. Their accessibility still affects your users."));
  }
  return lines;
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A page URL shortened to its path when it is on `origin`. */
export function pageLabel(url: string, origin?: string): string {
  try {
    const u = new URL(url);
    if (origin && u.origin === origin) return u.pathname + u.search || "/";
  } catch {
    // not a URL: show as given
  }
  return url;
}

/** One short line per page, printed as each page finishes. */
export function formatPageLine(page: PageResult, origin?: string): string {
  const label = pageLabel(page.url, origin);
  if (page.status === "failed") return `  ${pc.red("!")} ${label}  ${pc.red(`failed: ${page.error?.message ?? ""}`)}`;
  if (page.status === "skipped") return `  ${pc.dim("-")} ${label}  ${pc.dim(`skipped: ${page.skippedReason ?? ""}`)}`;
  if (page.summary.total === 0) return `  ${pc.green("✓")} ${label}  ${pc.dim("no issues found")}`;
  const parts = (["critical", "serious", "moderate", "minor"] as const)
    .filter((i) => page.summary.byImpact[i] > 0)
    .map((i) => impactColor[i](`${page.summary.byImpact[i]} ${i}`));
  return `  ${pc.red("✗")} ${label}  ${plural(page.summary.total, "issue")}: ${parts.join(", ")}`;
}

/** Summary of a multi-page run: totals, then site-level groups (impact, then pages affected). */
export function formatSiteSummary(result: SiteScanResult, maxGroups = 20): string {
  const { site, summary } = result;
  const s = site.summary;
  const origin = originOf(result.pages[0]?.url);
  const lines: string[] = [];
  const counts = [
    `${s.pagesScanned} scanned`,
    ...(s.pagesFailed ? [pc.red(`${s.pagesFailed} failed`)] : []),
    ...(s.pagesSkipped ? [`${s.pagesSkipped} skipped`] : []),
  ];
  const seconds = (result.durationMs / 1000).toFixed(1);
  lines.push(
    `${pc.bold("a11ymend")} checked ${plural(result.pages.length, "page")} in ${seconds} s: ${counts.join(", ")}`,
  );
  lines.push(...formatConfig(result), "");

  if (summary.total === 0) {
    lines.push(pc.green("No automatically detectable issues found for the selected rules."));
  } else {
    const parts = (["critical", "serious", "moderate", "minor"] as const)
      .filter((i) => summary.byImpact[i] > 0)
      .map((i) => impactColor[i](`${summary.byImpact[i]} ${i}`));
    const fixes = fixList(result);
    lines.push(`${pc.bold(plural(summary.total, "issue"))} on ${plural(s.pagesScanned, "page")}: ${parts.join(", ")}`);
    lines.push("");
    const indent = " ".repeat(12);
    for (const item of fixes.slice(0, maxGroups)) {
      const onPages = `on ${item.pages.length}/${s.pagesScanned} pages`;
      const head = `  ${impactColor[item.impact](item.impact.padEnd(9))} ${pc.bold(item.ruleId)}  `;
      if (item.elements === 1) {
        lines.push(`${head}${onPages}  ${pc.cyan(shorten(item.selectors[0] ?? "", 80))}`);
      } else {
        lines.push(`${head}${plural(item.elements, "element")} ${onPages}`);
      }
      lines.push(`${indent}${pc.dim(item.description)}`);
      if (FIX_LABEL[item.fixType]) lines.push(`${indent}${pc.cyan(FIX_LABEL[item.fixType] ?? "")}`);
      if (item.shared) {
        const where = item.pages.length === s.pagesScanned ? "every page" : `${item.pages.length} pages`;
        const what = item.elements === 1 ? "Same element" : `Same ${item.elements} elements`;
        lines.push(`${indent}${pc.green(`${what} on ${where}: fix once in the shared template.`)}`);
        if (item.elements > 1) {
          const more = item.elements > 3 ? ", …" : "";
          lines.push(
            `${indent}${pc.dim(
              item.selectors
                .slice(0, 3)
                .map((x) => shorten(x, 60))
                .join(", ") + more,
            )}`,
          );
        }
      } else {
        const shown = item.pages.slice(0, 3).map((p) => pageLabel(p, origin));
        const more = item.pages.length > 3 ? ` …and ${item.pages.length - 3} more` : "";
        lines.push(`${indent}${pc.dim(shown.join(", ") + more)}`);
      }
    }
    if (fixes.length > maxGroups) {
      lines.push(pc.dim(`  …and ${fixes.length - maxGroups} more (see JSON output)`));
    }
  }

  const failed = result.pages.filter((p) => p.status === "failed");
  if (failed.length) {
    lines.push("", pc.red(`${plural(failed.length, "page")} could not be scanned:`));
    for (const p of failed) lines.push(`  ${pageLabel(p.url, origin)}  ${pc.dim(p.error?.message ?? "")}`);
  }
  if (site.notes.length) {
    lines.push("", "Notes:");
    for (const n of site.notes) lines.push(pc.dim(`  - ${n}`));
  }
  if (s.needsReview > 0) {
    lines.push(
      "",
      pc.yellow(`${plural(s.needsReview, "item")} need manual review (see "needsReview" in JSON output).`),
    );
  }
  lines.push("", pc.dim(result.disclaimer));
  return lines.join("\n");
}

export function originOf(url: string | undefined): string | undefined {
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return undefined;
  }
}
