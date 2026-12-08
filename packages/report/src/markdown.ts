import type { Impact, PageResult, SiteScanResult } from "@a11ymend/core";
import { type FixItem, fixList } from "./fixlist";

export interface MarkdownOptions {
  /** Rows in the "Fix these first" table. @default 10 */
  maxGroups?: number;
  /** Pages listed in the collapsed "All pages" table. @default 50 */
  maxPages?: number;
  /** Longest output in characters; less important sections are dropped to fit. @default 60000 (GitHub comments allow 65536) */
  maxLength?: number;
  /** Heading text. @default "a11ymend accessibility report" */
  title?: string;
}

const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];
const FIX_TEXT: Record<string, string> = {
  "mark-decorative": 'Likely decorative: use `alt=""`',
  "describe-image": "Add alt text that describes the image",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Text from scanned pages (selectors, URLs, error messages) goes into a code span, so it can't
 * add Markdown, HTML, links or @mentions. Backticks and line breaks are replaced; in a table,
 * pipes are escaped (GitHub honours `\|` even inside code spans in tables).
 */
function code(text: string, inTable: boolean, max = 100): string {
  let t = text.replace(/[\r\n\t]+/g, " ").replace(/`/g, "'");
  if (t.length > max) t = `${t.slice(0, max - 1)}…`;
  if (inTable) t = t.replace(/\|/g, "\\|");
  return `\`${t}\``;
}

/** Plain text that may contain Markdown characters, e.g. axe rule descriptions or notes. */
function text(value: string, inTable = false): string {
  let t = value
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*_[\]<>#!]/g, (c) => `\\${c}`)
    .replace(/@/g, "@​");
  if (inTable) t = t.replace(/\|/g, "\\|");
  return t;
}

/** A page URL shortened to its path when it is on the site's main origin. */
function pageLabel(url: string, origin: string | undefined): string {
  try {
    const u = new URL(url);
    if (origin && u.origin === origin) return u.pathname + u.search || "/";
  } catch {
    // not a URL (an unresolvable input): show as given
  }
  return url;
}

function ruleLink(item: FixItem): string {
  return /^https:\/\//.test(item.helpUrl) ? `[${item.ruleId}](${item.helpUrl})` : item.ruleId;
}

function element(item: FixItem): string {
  const first = item.selectors[0] ?? "";
  if (item.elements === 1) return code(first, true, 80);
  return `${item.elements} elements, e.g. ${code(first, true, 60)}`;
}

function howToFix(item: FixItem, pagesScanned: number): string {
  const base = FIX_TEXT[item.fixType] ?? text(item.description, true);
  if (item.shared) {
    const where = item.pages.length === pagesScanned ? "every page" : `${item.pages.length} pages`;
    const same = item.elements === 1 ? "Same element" : "Same elements";
    return `${base}. ${same} on ${where}: likely a shared template, so one fix covers them all.`;
  }
  return base;
}

function pageResultText(p: PageResult, inTable: boolean): string {
  if (p.status === "failed") return `failed: ${code(p.error?.message ?? "unknown error", inTable, 160)}`;
  if (p.status === "skipped") return `skipped: ${text(p.skippedReason ?? "", inTable)}`;
  if (p.summary.total === 0) return "no issues found by automated checks";
  const parts = IMPACT_ORDER.filter((i) => p.summary.byImpact[i] > 0).map((i) => `${p.summary.byImpact[i]} ${i}`);
  return `${plural(p.summary.total, "issue")} (${parts.join(", ")})`;
}

/**
 * A Markdown summary of a scan, for GitHub job summaries and pull request comments: counts by
 * impact, the site-level groups to fix first, pages that failed, and the disclaimer.
 */
export function toMarkdownSummary(result: SiteScanResult, options: MarkdownOptions = {}): string {
  const maxGroups = options.maxGroups ?? 10;
  const maxPages = options.maxPages ?? 50;
  const maxLength = options.maxLength ?? 60_000;
  const { site, summary } = result;
  const s = site.summary;
  let origin: string | undefined;
  try {
    origin = new URL(result.pages[0]?.url ?? result.target).origin;
  } catch {
    origin = undefined;
  }

  const head: string[] = [`## ${options.title ?? "a11ymend accessibility report"}`, ""];
  const attempted = result.pages.length;
  const pageText = attempted === 1 ? "1 page" : `${s.pagesScanned} of ${attempted} pages`;
  head.push(
    summary.total === 0
      ? `No issues found by automated checks on ${pageText}.`
      : `**${plural(summary.total, "issue")}** on ${pageText}.`,
  );
  head.push("");
  head.push("| Critical | Serious | Moderate | Minor | Needs review | Failed pages |");
  head.push("|---:|---:|---:|---:|---:|---:|");
  head.push(
    `| ${summary.byImpact.critical} | ${summary.byImpact.serious} | ${summary.byImpact.moderate} | ${summary.byImpact.minor} | ${s.needsReview} | ${s.pagesFailed} |`,
  );
  head.push("");

  const fixes = fixList(result);
  const fixFirst = (count: number): string[] => {
    if (!fixes.length || count <= 0) return [];
    const out = [
      "### Fix these first",
      "",
      "| Impact | Rule | Pages | Element | How to fix |",
      "|---|---|---:|---|---|",
    ];
    for (const item of fixes.slice(0, count)) {
      out.push(
        `| ${item.impact} | ${ruleLink(item)} | ${item.pages.length}/${s.pagesScanned} | ${element(item)} | ${howToFix(item, s.pagesScanned)} |`,
      );
    }
    if (fixes.length > count) {
      out.push("", `…and ${fixes.length - count} more in the JSON report.`);
    }
    out.push("");
    return out;
  };

  const failed = result.pages.filter((p) => p.status === "failed");
  const failedSection: string[] = failed.length
    ? [
        `### Pages that could not be scanned (${failed.length})`,
        "",
        ...failed
          .slice(0, maxPages)
          .map(
            (p) =>
              `- ${code(pageLabel(p.url, origin), false)}: ${code(p.error?.message ?? "unknown error", false, 200)}`,
          ),
        ...(failed.length > maxPages ? [`- …and ${failed.length - maxPages} more`] : []),
        "",
      ]
    : [];

  const allPages: string[] =
    attempted > 1
      ? [
          "<details>",
          `<summary>All pages (${attempted})</summary>`,
          "",
          "| Page | Result |",
          "|---|---|",
          ...result.pages
            .slice(0, maxPages)
            .map((p) => `| ${code(pageLabel(p.url, origin), true)} | ${pageResultText(p, true)} |`),
          ...(attempted > maxPages ? [`| … | ${attempted - maxPages} more in the JSON report |`] : []),
          "",
          "</details>",
          "",
        ]
      : [];

  const notes: string[] = site.notes.length ? ["**Notes**", "", ...site.notes.map((n) => `- ${text(n)}`), ""] : [];
  const footer = [`> **Note:** ${text(result.disclaimer)}`, ""];

  // Drop the least important parts until it fits: all-pages table, notes, then fewer groups.
  let groups = maxGroups;
  let parts = [head, fixFirst(groups), failedSection, allPages, notes, footer];
  const size = () => parts.flat().join("\n").length;
  if (size() > maxLength) parts = [head, fixFirst(groups), failedSection, notes, footer];
  if (size() > maxLength) parts = [head, fixFirst(groups), failedSection, footer];
  while (size() > maxLength && groups > 1) {
    groups = Math.floor(groups / 2);
    parts = [head, fixFirst(groups), failedSection.slice(0, 12), footer];
  }
  return `${parts.flat().join("\n").trimEnd()}\n`;
}
