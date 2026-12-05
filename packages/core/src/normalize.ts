import { createHash } from "node:crypto";
import type { NodeResult, Result } from "axe-core";
import { IMPACTS, type Impact, type Issue, type IssueGroup, type ScanSummary } from "./types";

/** "wcag111" -> "1.1.1", "wcag1410" -> "1.4.10". Level tags like "wcag2aa" are ignored. */
export function wcagCriteria(tags: string[]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
    if (m) out.push(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return out;
}

/** axe targets can be nested arrays (iframes, shadow DOM). */
export function selectorOf(target: NodeResult["target"]): string {
  return target.map((part) => (Array.isArray(part) ? part.join(" >>> ") : String(part))).join(" >>> ");
}

export function fingerprint(ruleId: string, selector: string, page: string): string {
  const normalized = selector.replace(/\s+/g, " ").trim();
  return createHash("sha256").update(`${ruleId}\n${normalized}\n${page}`).digest("hex").slice(0, 16);
}

function toImpact(value: string | null | undefined, fallback: Impact): Impact {
  return (IMPACTS as readonly string[]).includes(value ?? "") ? (value as Impact) : fallback;
}

/** Flatten axe results into one Issue per (rule, element). */
export function toIssues(results: Result[], page: string): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const rule of results) {
    const wcag = wcagCriteria(rule.tags);
    for (const node of rule.nodes) {
      const selector = selectorOf(node.target);
      const fp = fingerprint(rule.id, selector, page);
      if (seen.has(fp)) continue;
      seen.add(fp);
      issues.push({
        fingerprint: fp,
        ruleId: rule.id,
        impact: toImpact(node.impact ?? rule.impact, "moderate"),
        wcag,
        description: rule.help,
        helpUrl: rule.helpUrl,
        selector,
        html: node.html,
        failureSummary: node.failureSummary ?? "",
      });
    }
  }
  return sortIssues(issues);
}

/** Most severe first, then by rule id, then selector. */
export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) =>
      IMPACTS.indexOf(b.impact) - IMPACTS.indexOf(a.impact) ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.selector.localeCompare(b.selector),
  );
}

export function summarize(issues: Issue[]): ScanSummary {
  const byImpact: Record<Impact, number> = { minor: 0, moderate: 0, serious: 0, critical: 0 };
  const byRule: Record<string, number> = {};
  for (const issue of issues) {
    byImpact[issue.impact]++;
    byRule[issue.ruleId] = (byRule[issue.ruleId] ?? 0) + 1;
  }
  return { total: issues.length, byImpact, byRule };
}

const OPENING_TAG = /^\s*<([a-zA-Z][\w-]*)([^>]*)>/;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/**
 * The "shape" of an element, ignoring text and attribute values except classes:
 * `<tr data-route="pune" role="button">` -> `<tr data-route role>`.
 * Elements rendered from the same template get the same pattern.
 */
export function elementPattern(html: string): string {
  const m = OPENING_TAG.exec(html);
  if (!m) return html.trim().slice(0, 80);
  const tag = (m[1] ?? "").toLowerCase();
  const names = new Set<string>();
  let classes = "";
  for (const a of (m[2] ?? "").matchAll(ATTRIBUTE)) {
    const name = (a[1] ?? "").toLowerCase();
    if (name === "class") {
      const value = a[2] ?? a[3] ?? a[4] ?? "";
      classes = [...new Set(value.split(/\s+/).filter(Boolean))].sort().join(" ");
    } else {
      names.add(name);
    }
  }
  const parts = [...names].sort();
  if (classes) parts.push(`class="${classes}"`);
  return parts.length ? `<${tag} ${parts.join(" ")}>` : `<${tag}>`;
}

/** Group issues by rule and fix type, with a per-pattern breakdown. Most severe and largest groups first. */
export function groupIssues(issues: Issue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  const patternCounts = new Map<string, Map<string, number>>();
  for (const issue of issues) {
    const fixType = issue.fix?.type ?? issue.ruleId;
    const id = `${issue.ruleId}\n${fixType}`;
    let group = groups.get(id);
    if (!group) {
      group = {
        key: createHash("sha256").update(id).digest("hex").slice(0, 16),
        ruleId: issue.ruleId,
        fixType,
        ...(issue.fix ? { suggestion: issue.fix.suggestion } : {}),
        impact: issue.impact,
        wcag: issue.wcag,
        description: issue.description,
        helpUrl: issue.helpUrl,
        count: 0,
        patterns: [],
        example: {
          selector: issue.selector,
          html: issue.html,
          ...(issue.fix ? { reason: issue.fix.reason } : {}),
        },
        fingerprints: [],
      };
      groups.set(id, group);
      patternCounts.set(id, new Map());
    }
    group.count++;
    group.fingerprints.push(issue.fingerprint);
    if (IMPACTS.indexOf(issue.impact) > IMPACTS.indexOf(group.impact)) group.impact = issue.impact;
    const counts = patternCounts.get(id) as Map<string, number>;
    const pattern = elementPattern(issue.html);
    counts.set(pattern, (counts.get(pattern) ?? 0) + 1);
  }
  for (const [id, group] of groups) {
    group.patterns = [...(patternCounts.get(id) ?? [])]
      .map(([pattern, count]) => ({ pattern, count }))
      .sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern));
  }
  return [...groups.values()].sort(
    (a, b) =>
      IMPACTS.indexOf(b.impact) - IMPACTS.indexOf(a.impact) ||
      a.ruleId.localeCompare(b.ruleId) ||
      b.count - a.count ||
      a.fixType.localeCompare(b.fixType),
  );
}
