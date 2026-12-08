import { describe, expect, it } from "vitest";
import {
  cleanUrl,
  type Issue,
  linkSkipReason,
  type PageResult,
  pageIdentity,
  parseRobots,
  parseSitemap,
  parseUrlList,
  siteGroups,
  siteSummary,
} from "../src/index";

describe("parseRobots", () => {
  const robots = parseRobots(
    [
      "# comment",
      "User-agent: googlebot",
      "Disallow: /",
      "",
      "User-agent: *",
      "Disallow: /private/",
      "Allow: /private/press/",
      "Disallow: /*.json$",
      "Disallow: /search?",
      "Disallow:",
      "Sitemap: https://example.com/sitemap.xml",
    ].join("\n"),
  );

  it("uses the * group when there is no a11ymend group", () => {
    expect(robots.isAllowed("/")).toBe(true);
    expect(robots.isAllowed("/private/report.html")).toBe(false);
  });
  it("lets the longest rule win, Allow on a tie", () => {
    expect(robots.isAllowed("/private/press/2026.html")).toBe(true);
    expect(parseRobots("User-agent: *\nDisallow: /a\nAllow: /a").isAllowed("/a")).toBe(true);
  });
  it("supports * and $", () => {
    expect(robots.isAllowed("/data/feed.json")).toBe(false);
    expect(robots.isAllowed("/data/feed.json.html")).toBe(true);
    expect(robots.isAllowed("/search?q=x")).toBe(false);
    expect(robots.isAllowed("/search")).toBe(true);
  });
  it("collects sitemaps", () => {
    expect(robots.sitemaps).toEqual(["https://example.com/sitemap.xml"]);
  });
  it("prefers an a11ymend group, matched by its exact name", () => {
    const own = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: a11ymend\nDisallow: /slow/");
    expect(own.isAllowed("/page")).toBe(true);
    expect(own.isAllowed("/slow/x")).toBe(false);
    // "a" is not a prefix match for a11ymend
    expect(parseRobots("User-agent: a\nDisallow: /").isAllowed("/x")).toBe(true);
  });
  it("treats a group of several agents as one", () => {
    const shared = parseRobots("User-agent: bingbot\nUser-agent: a11ymend\nDisallow: /x");
    expect(shared.isAllowed("/x")).toBe(false);
  });
});

describe("parseSitemap", () => {
  it("reads <loc> from a urlset, with entities and CDATA", () => {
    const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc> https://a.example/?a=1&amp;b=2 </loc></url>
      <url><loc><![CDATA[https://a.example/x]]></loc></url></urlset>`;
    expect(parseSitemap(xml)).toEqual({ kind: "urlset", locs: ["https://a.example/?a=1&b=2", "https://a.example/x"] });
  });
  it("recognises a sitemap index", () => {
    const xml = "<sitemapindex><sitemap><loc>https://a.example/s1.xml</loc></sitemap></sitemapindex>";
    expect(parseSitemap(xml)).toEqual({ kind: "index", locs: ["https://a.example/s1.xml"] });
  });
  it("ignores DTD entities (no XXE)", () => {
    const xml = `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><urlset><url><loc>&e;</loc></url></urlset>`;
    expect(parseSitemap(xml).locs).toEqual(["&e;"]);
  });
});

describe("URL rules", () => {
  it("cleanUrl drops the fragment and tracking parameters and sorts the query", () => {
    expect(cleanUrl(new URL("https://a.example/p?utm_source=x&b=2&a=1&fbclid=z#top")).href).toBe(
      "https://a.example/p?a=1&b=2",
    );
    expect(cleanUrl(new URL("https://a.example/p?utm_medium=x")).href).toBe("https://a.example/p");
  });
  it("pageIdentity ignores the query unless keepQuery", () => {
    const a = new URL("https://a.example/?p=1");
    const b = new URL("https://a.example/?p=2");
    expect(pageIdentity(a, false)).toBe(pageIdentity(b, false));
    expect(pageIdentity(a, true)).not.toBe(pageIdentity(b, true));
  });
  it.each([
    ["https://a.example/logout", true],
    ["https://a.example/account/sign-out", true],
    ["https://a.example/wp-login.php", true],
    ["https://a.example/cart/add?item=1", true],
    ["https://a.example/?add-to-cart=42", true],
    ["https://a.example/shop/checkout", true],
    ["https://a.example/posts/1/delete", true],
    ["https://a.example/items?action=remove", true],
    ["https://a.example/newsletter/unsubscribe", true],
    ["https://a.example/files/report.pdf", true],
    ["mailto:x@a.example", true],
    ["https://a.example/about", false],
    ["https://a.example/authors/jane", false],
    ["https://a.example/blog/removing-barriers", false],
    ["https://a.example/registry", false],
    ["https://a.example/page.html", false],
  ])("linkSkipReason(%s) skips: %s", (url, skip) => {
    expect(Boolean(linkSkipReason(new URL(url)))).toBe(skip);
  });
  it("parseUrlList skips blanks and comments but keeps # inside URLs", () => {
    const text = "# pages\nhttps://a.example/\n\n  https://a.example/b#frag  # trailing note\r\n#https://a.example/c\n";
    expect(parseUrlList(text)).toEqual(["https://a.example/", "https://a.example/b#frag"]);
  });
});

describe("siteGroups", () => {
  const issue = (ruleId: string, selector: string, impact: Issue["impact"], page: string): Issue => ({
    fingerprint: `${ruleId}-${selector}-${page}`,
    ruleId,
    impact,
    wcag: [],
    description: ruleId,
    helpUrl: "https://dequeuniversity.com/x",
    selector,
    html: `<a class="icon" href="/x">`,
    failureSummary: "",
    page,
  });
  const page = (url: string, issues: Issue[]): PageResult => ({
    url,
    status: "scanned",
    depth: 0,
    durationMs: 1,
    summary: { total: issues.length, byImpact: { minor: 0, moderate: 0, serious: 0, critical: 0 }, byRule: {} },
    issues,
    groups: [],
    needsReview: [],
  });

  it("merges the same issue across pages and sorts by impact, then pages affected", () => {
    const pages = ["/", "/a", "/b"].map((u) =>
      page(u, [
        issue("link-name", "header > a.icon", "serious", u),
        ...(u === "/a" ? [issue("color-contrast", "p", "serious", u), issue("label", "input", "critical", u)] : []),
      ]),
    );
    const groups = siteGroups(pages);
    expect(groups.map((g) => [g.ruleId, g.pageCount])).toEqual([
      ["label", 1],
      ["link-name", 3],
      ["color-contrast", 1],
    ]);
    expect(groups[1]?.pages).toEqual(["/", "/a", "/b"]);
    expect(groups[1]?.fingerprints).toHaveLength(3);
  });

  it("counts pages by status", () => {
    const failed: PageResult = {
      ...page("/x", []),
      status: "failed",
      error: { code: "NAVIGATION_FAILED", message: "" },
    };
    const skipped: PageResult = { ...page("/y", []), status: "skipped", skippedReason: "not an HTML page" };
    const s = siteSummary([page("/", [issue("label", "input", "critical", "/")]), failed, skipped]);
    expect(s).toMatchObject({ total: 1, pagesScanned: 1, pagesFailed: 1, pagesSkipped: 1 });
    expect(s.byImpact.critical).toBe(1);
  });
});
