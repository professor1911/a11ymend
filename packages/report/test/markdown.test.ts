import {
  DISCLAIMER,
  type Issue,
  type PageResult,
  type SiteScanResult,
  siteGroups,
  siteSummary,
  summarize,
} from "@a11ymend/core";
import { describe, expect, it } from "vitest";
import { fixList, toMarkdownSummary } from "../src/index";

const issue = (page: string, selector: string, over: Partial<Issue> = {}): Issue => ({
  fingerprint: `${page}-${selector}`,
  ruleId: "link-name",
  impact: "serious",
  wcag: ["2.4.4"],
  description: "Links must have discernible text",
  helpUrl: "https://dequeuniversity.com/rules/axe/4.14/link-name",
  selector,
  html: '<a class="icon">',
  failureSummary: "",
  page,
  ...over,
});

const page = (url: string, issues: Issue[], over: Partial<PageResult> = {}): PageResult => ({
  url,
  status: "scanned",
  depth: 0,
  durationMs: 1,
  summary: summarize(issues),
  issues,
  groups: [],
  needsReview: [],
  ...over,
});

function result(pages: PageResult[], notes: string[] = []): SiteScanResult {
  const issues = pages.flatMap((p) => p.issues);
  return {
    schemaVersion: 2,
    tool: { name: "a11ymend", version: "0.2.0", axeVersion: "4.14.1" },
    target: pages[0]?.url ?? "",
    scannedAt: "2026-01-01T00:00:00.000Z",
    durationMs: 10,
    config: { tags: ["wcag2a"], include: [], exclude: [], strict: false, ignoreThirdParty: false },
    summary: summarize(issues),
    issues,
    groups: [],
    needsReview: [],
    pages,
    site: {
      summary: siteSummary(pages),
      groups: siteGroups(pages),
      discovery: { targets: [], crawl: true, maxPages: 20, maxDepth: 3, keepQuery: false, concurrency: 2 },
      notes,
    },
    disclaimer: DISCLAIMER,
  };
}

const O = "https://shop.example";

describe("toMarkdownSummary", () => {
  it("shows counts, the shared-template group first, failed pages and the disclaimer", () => {
    const pages = [
      page(`${O}/`, [issue(`${O}/`, "header > a.icon")]),
      page(`${O}/about`, [issue(`${O}/about`, "header > a.icon")]),
      page(`${O}/contact`, [
        issue(`${O}/contact`, "header > a.icon"),
        issue(`${O}/contact`, "#name", { ruleId: "label", impact: "critical", html: "<input id=name>" }),
      ]),
      page(`${O}/broken`, [], {
        status: "failed",
        error: { code: "NAVIGATION_FAILED", message: `Could not load ${O}/broken: HTTP 500` },
      }),
    ];
    const md = toMarkdownSummary(result(pages));
    expect(md).toContain("## a11ymend accessibility report");
    expect(md).toContain("**4 issues** on 3 of 4 pages.");
    expect(md).toContain("| 1 | 3 | 0 | 0 | 0 | 1 |");
    expect(md).toContain(
      "| serious | [link-name](https://dequeuniversity.com/rules/axe/4.14/link-name) | 3/3 | `header > a.icon` | Links must have discernible text. Same element on every page: likely a shared template, so one fix covers them all. |",
    );
    expect(md).toContain("| critical | [label]");
    expect(md).toContain("### Pages that could not be scanned (1)");
    expect(md).toContain("- `/broken`: `Could not load https://shop.example/broken: HTTP 500`");
    expect(md).toContain("<summary>All pages (4)</summary>");
    expect(md.trimEnd().endsWith(`> **Note:** ${DISCLAIMER.replace(/\./g, ".")}`)).toBe(true);
  });

  it("keeps page content from adding Markdown, HTML, links or mentions", () => {
    const evil = "a[href='x'] | <img src=x onerror=alert(1)> `code` @octocat\n## heading";
    const pages = [page(`${O}/`, [issue(`${O}/`, evil)])];
    const md = toMarkdownSummary(
      result(pages, ["Note with <b>html</b> and @someone and [link](https://evil.example)"]),
    );
    const row = md.split("\n").find((l) => l.startsWith("| serious")) ?? "";
    // One code span, pipes escaped, backticks and line breaks replaced.
    expect(row).toContain("`a[href='x'] \\| <img src=x onerror=alert(1)> 'code' @octocat ## heading`");
    expect(row.split(" | ")).toHaveLength(5);
    const note = md.split("\n").find((l) => l.startsWith("- Note")) ?? "";
    expect(note).toBe("- Note with \\<b\\>html\\</b\\> and @​someone and \\[link\\](https://evil.example)");
  });

  it("drops sections to stay under maxLength", () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      page(`${O}/p${i}`, [issue(`${O}/p${i}`, `#el-${i}`, { ruleId: `rule-${i}` })]),
    );
    const md = toMarkdownSummary(result(many), { maxLength: 2500 });
    expect(md.length).toBeLessThanOrEqual(2500);
    expect(md).toContain(DISCLAIMER.slice(0, 40));
    expect(md).not.toContain("<details>");
  });

  it("says so when nothing was found", () => {
    const md = toMarkdownSummary(result([page(`${O}/`, [])]));
    expect(md).toContain("No issues found by automated checks on 1 page.");
    expect(md).not.toContain("Fix these first");
  });
});

describe("fixList", () => {
  it("keeps shared groups apart and rolls up one-page issues by rule", () => {
    const img = (p: string, n: number) =>
      issue(p, `img:nth-child(${n})`, { ruleId: "image-alt", impact: "critical", html: "<img>" });
    const pages = [
      page(`${O}/`, [issue(`${O}/`, "header > a.icon"), img(`${O}/`, 1), img(`${O}/`, 2)]),
      page(`${O}/a`, [issue(`${O}/a`, "header > a.icon"), img(`${O}/a`, 3)]),
    ];
    const items = fixList(result(pages));
    expect(items.map((i) => [i.ruleId, i.shared, i.pages.length, i.elements])).toEqual([
      ["image-alt", false, 2, 3],
      ["link-name", true, 2, 1],
    ]);
  });
});
