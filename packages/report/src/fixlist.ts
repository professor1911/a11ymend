import { IMPACTS, type Impact, type SiteScanResult } from "@a11ymend/core";

/** One line of "what to fix", for terminal output and Markdown summaries. */
export interface FixItem {
  impact: Impact;
  ruleId: string;
  fixType: string;
  description: string;
  helpUrl: string;
  /**
   * True when it is the same element (same selector and shape) on several pages: most likely
   * a shared template, where one fix covers every page.
   */
  shared: boolean;
  /** Pages affected, in scan order. */
  pages: string[];
  /** Elements affected. For a shared item, an element repeated on every page counts once. */
  elements: number;
  /** Selectors of the elements (up to 5), first one first. */
  selectors: string[];
}

const MAX_SELECTORS = 5;

/**
 * What to fix, most important first: impact, then pages affected, then elements.
 * Issues on several pages with the same rule, fix type and set of pages become one shared item
 * ("fix the header once"). Issues found on one page only are rolled up by rule and fix type,
 * so 30 separate images read as one line.
 */
export function fixList(result: SiteScanResult): FixItem[] {
  const items: FixItem[] = [];
  const rollups = new Map<string, FixItem>();
  for (const g of result.site.groups) {
    const shared = g.pageCount > 1;
    const id = [g.ruleId, g.fixType, ...(shared ? g.pages : [])].join("\n");
    let item = rollups.get(id);
    if (!item) {
      item = {
        impact: g.impact,
        ruleId: g.ruleId,
        fixType: g.fixType,
        description: g.description,
        helpUrl: g.helpUrl,
        shared,
        pages: [],
        elements: 0,
        selectors: [],
      };
      rollups.set(id, item);
      items.push(item);
    }
    // A shared group has one fingerprint per page, but it is one element in the template.
    item.elements += shared ? 1 : g.fingerprints.length;
    if (item.selectors.length < MAX_SELECTORS) item.selectors.push(g.selector);
    for (const page of g.pages) if (!item.pages.includes(page)) item.pages.push(page);
    if (IMPACTS.indexOf(g.impact) > IMPACTS.indexOf(item.impact)) item.impact = g.impact;
  }
  return items.sort(
    (a, b) =>
      IMPACTS.indexOf(b.impact) - IMPACTS.indexOf(a.impact) ||
      b.pages.length - a.pages.length ||
      b.elements - a.elements ||
      a.ruleId.localeCompare(b.ruleId),
  );
}
