import { type Impact, type ScanResult, THIRD_PARTY_SELECTORS } from "@a11ymend/core";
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

/** Human-readable summary for the terminal. Repeated issues are shown once per group. */
export function formatSummary(result: ScanResult, maxGroups = 20): string {
  const { summary, config } = result;
  const lines: string[] = [];
  lines.push(`${pc.bold("a11ymend")} scanned ${pc.cyan(result.target)} in ${result.durationMs} ms`);
  lines.push(pc.dim(`Rules: ${config.tags.join(", ")}${config.strict ? " (strict: includes best practices)" : ""}`));
  const custom = config.exclude.filter((s) => !(config.ignoreThirdParty && THIRD_PARTY_SELECTORS.includes(s)));
  if (custom.length) lines.push(pc.dim(`Excluded: ${custom.join(", ")}`));
  if (config.ignoreThirdParty) {
    lines.push(pc.dim("Known third-party widgets were left out. Their accessibility still affects your users."));
  }
  lines.push("");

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
function formatGroups(result: ScanResult, maxGroups: number): string[] {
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
