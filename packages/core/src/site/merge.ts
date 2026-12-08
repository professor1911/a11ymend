import { createHash } from "node:crypto";
import { elementPattern } from "../normalize";
import { IMPACTS, type PageResult, type SiteIssueGroup, type SiteSummary } from "../types";

/**
 * Merge the same issue across pages: same rule, fix type, selector and element pattern.
 * Template parts (header, footer, cookie banner) produce one group listing every page they're on.
 * Most severe first, then by pages affected.
 */
export function siteGroups(pages: PageResult[]): SiteIssueGroup[] {
  const groups = new Map<string, SiteIssueGroup>();
  for (const page of pages) {
    for (const issue of page.issues) {
      const fixType = issue.fix?.type ?? issue.ruleId;
      const selector = issue.selector.replace(/\s+/g, " ").trim();
      const pattern = elementPattern(issue.html);
      const id = `${issue.ruleId}\n${fixType}\n${selector}\n${pattern}`;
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
          selector,
          pattern,
          example: { html: issue.html, ...(issue.fix ? { reason: issue.fix.reason } : {}) },
          pageCount: 0,
          pages: [],
          fingerprints: [],
        };
        groups.set(id, group);
      }
      if (!group.pages.includes(page.url)) {
        group.pages.push(page.url);
        group.pageCount++;
      }
      group.fingerprints.push(issue.fingerprint);
      if (IMPACTS.indexOf(issue.impact) > IMPACTS.indexOf(group.impact)) group.impact = issue.impact;
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      IMPACTS.indexOf(b.impact) - IMPACTS.indexOf(a.impact) ||
      b.pageCount - a.pageCount ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.selector.localeCompare(b.selector),
  );
}

export function siteSummary(pages: PageResult[]): SiteSummary {
  const summary: SiteSummary = {
    total: 0,
    byImpact: { minor: 0, moderate: 0, serious: 0, critical: 0 },
    byRule: {},
    pagesScanned: 0,
    pagesFailed: 0,
    pagesSkipped: 0,
    needsReview: 0,
  };
  for (const page of pages) {
    if (page.status === "scanned") summary.pagesScanned++;
    else if (page.status === "failed") summary.pagesFailed++;
    else summary.pagesSkipped++;
    summary.needsReview += page.needsReview.length;
    for (const issue of page.issues) {
      summary.total++;
      summary.byImpact[issue.impact]++;
      summary.byRule[issue.ruleId] = (summary.byRule[issue.ruleId] ?? 0) + 1;
    }
  }
  return summary;
}
