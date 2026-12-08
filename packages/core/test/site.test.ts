import { type Browser, chromium } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { DISCLAIMER, type PageResult, ScanError, scan, scanSite, USER_AGENT } from "../src/index";
import { fixture, type SiteServer, serveSite } from "./helpers";

let browser: Browser;
let site: SiteServer;
beforeAll(async () => {
  browser = await chromium.launch();
  site = await serveSite();
});
afterAll(async () => {
  await site?.close();
  await browser?.close();
});

const paths = (pages: PageResult[]) => pages.map((p) => new URL(p.url).pathname + new URL(p.url).search).sort();

describe("scanSite() with a list of pages", () => {
  it("scans each page, keeps v1 fields valid, and merges the shared header issue", async () => {
    const result = await scanSite(
      [`${site.origin}/index.html`, `${site.origin}/about.html`, `${site.origin}/contact.html`],
      { browser },
    );
    expect(result.schemaVersion).toBe(2);
    expect(result.disclaimer).toBe(DISCLAIMER);
    expect(result.pages.map((p) => p.status)).toEqual(["scanned", "scanned", "scanned"]);
    expect(result.target).toBe(`${site.origin}/index.html`);

    // v1 fields: totals over all pages, every issue says which page it is on.
    expect(result.summary.total).toBe(result.issues.length);
    expect(result.issues.every((i) => i.page?.startsWith(site.origin))).toBe(true);
    expect(new Set(result.issues.map((i) => i.fingerprint)).size).toBe(result.issues.length);
    expect(result.groups.find((g) => g.ruleId === "link-name")?.count).toBeGreaterThanOrEqual(3);

    // The header's search link has no name on every page: one site group, 3 pages.
    const header = result.site.groups.find((g) => g.ruleId === "link-name" && g.selector.includes("icon-search"));
    expect(header?.pageCount).toBe(3);
    expect(header?.pages).toHaveLength(3);
    // The unlabelled input is only on the contact page.
    const label = result.site.groups.find((g) => g.ruleId === "label");
    expect(label?.pageCount).toBe(1);
    expect(label?.pages).toEqual([`${site.origin}/contact.html`]);
    expect(result.site.summary).toMatchObject({ pagesScanned: 3, pagesFailed: 0, total: result.summary.total });
  });

  it("records a broken page as failed and keeps going", async () => {
    const seen: string[] = [];
    const result = await scanSite([`${site.origin}/missing.html`, `${site.origin}/about.html`], {
      browser,
      onPage: (p) => seen.push(p.status),
    });
    const [broken, about] = result.pages;
    expect(broken?.status).toBe("failed");
    expect(broken?.error?.code).toBe("NAVIGATION_FAILED");
    expect(broken?.error?.message).toContain("404");
    expect(about?.status).toBe("scanned");
    expect(result.site.summary).toMatchObject({ pagesScanned: 1, pagesFailed: 1 });
    expect(seen.sort()).toEqual(["failed", "scanned"]);
  });

  it("records a target that can't be resolved as failed", async () => {
    const result = await scanSite([fixture("clean.html"), "no-such-file.html"], { browser });
    expect(result.pages.map((p) => [p.status, p.error?.code])).toEqual([
      ["scanned", undefined],
      ["failed", "TARGET_NOT_FOUND"],
    ]);
  });

  it("skips responses that are not HTML", async () => {
    const result = await scanSite([`${site.origin}/robots.txt`], { browser });
    expect(result.pages[0]?.status).toBe("skipped");
    expect(result.pages[0]?.skippedReason).toContain("not an HTML page");
  });

  it("drops duplicate targets", async () => {
    const result = await scanSite([`${site.origin}/about.html`, `${site.origin}/about.html#x`], { browser });
    expect(result.pages).toHaveLength(1);
  });

  it("rejects out-of-range options and empty input", async () => {
    await expect(scanSite([site.origin], { browser, maxPages: 500 })).rejects.toMatchObject({ code: "INVALID_OPTION" });
    await expect(scanSite([site.origin], { browser, concurrency: 0 })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    await expect(scanSite([], { browser })).rejects.toBeInstanceOf(ScanError);
    await expect(scanSite([fixture("clean.html")], { browser, crawl: true })).rejects.toMatchObject({
      code: "INVALID_TARGET",
    });
  });
});

describe("scanSite() crawl", () => {
  it("follows same-origin links within the depth limit and skips unsafe links", async () => {
    const result = await scanSite([`${site.origin}/index.html`], { browser, crawl: true, concurrency: 3 });
    expect(paths(result.pages)).toEqual([
      "/about.html",
      "/blog/index.html",
      "/blog/post-1.html",
      "/blog/post-2.html",
      "/contact.html",
      "/index.html",
      "/missing.html",
      "/products.html?id=1",
      "/search.html",
    ]);
    // post-3 is 4 links away (default maxDepth 3); products?id=2 is the same path as ?id=1.
    const depthOf = Object.fromEntries(result.pages.map((p) => [new URL(p.url).pathname, p.depth]));
    expect(depthOf).toMatchObject({ "/index.html": 0, "/blog/index.html": 1, "/blog/post-2.html": 3 });
    expect(result.pages.find((p) => p.url.endsWith("post-1.html"))?.foundOn).toBe(`${site.origin}/blog/index.html`);

    // Never requested: robots.txt-disallowed, sign-out, cart, unsubscribe, PDF.
    const requested = site.requests.map((r) => r.path);
    for (const p of [
      "/private/secret.html",
      "/logout",
      "/cart/add?item=1",
      "/newsletter/unsubscribe",
      "/brochure.pdf",
    ]) {
      expect(requested).not.toContain(p);
    }
    expect(result.site.notes.join(" ")).toMatch(/robots\.txt/);
    expect(result.site.summary.pagesFailed).toBe(1);

    const header = result.site.groups.find((g) => g.ruleId === "link-name" && g.selector.includes("icon-search"));
    expect(header?.pageCount).toBe(result.site.summary.pagesScanned);
    expect(result.site.summary.pagesScanned).toBe(8);
  });

  it("respects maxPages and maxDepth", async () => {
    const limited = await scanSite([`${site.origin}/index.html`], { browser, crawl: true, maxPages: 3 });
    expect(limited.pages).toHaveLength(3);
    expect(limited.site.notes.join(" ")).toContain("Stopped at 3 pages");

    const shallow = await scanSite([`${site.origin}/index.html`], { browser, crawl: true, maxDepth: 0 });
    expect(paths(shallow.pages)).toEqual(["/index.html"]);
  });

  it("keepQuery scans query-string variants as separate pages", async () => {
    const result = await scanSite([`${site.origin}/index.html`], {
      browser,
      crawl: true,
      maxDepth: 1,
      keepQuery: true,
    });
    const products = paths(result.pages).filter((p) => p.startsWith("/products"));
    expect(products).toEqual(["/products.html?id=1", "/products.html?id=2"]);
    // Fingerprints keep the query apart.
    const fps = result.issues.filter((i) => i.page?.includes("products")).map((i) => i.fingerprint);
    expect(new Set(fps).size).toBe(fps.length);
  });

  it("sends the a11ymend User-Agent to pages and robots.txt", async () => {
    const before = site.requests.length;
    await scanSite([`${site.origin}/index.html`], { browser, crawl: true, maxPages: 2 });
    const recent = site.requests.slice(before);
    expect(recent.find((r) => r.path === "/robots.txt")?.headers["user-agent"]).toBe(USER_AGENT);
    expect(recent.find((r) => r.path === "/index.html")?.headers["user-agent"]).toBe(USER_AGENT);
  });
});

describe("scanSite() sitemap", () => {
  it("reads same-origin pages from a sitemap, applying robots.txt", async () => {
    const result = await scanSite([], { browser, sitemap: `${site.origin}/sitemap.xml` });
    expect(paths(result.pages)).toEqual([
      "/about.html",
      "/contact.html",
      "/index.html",
      "/missing.html",
      "/products.html?id=1",
    ]);
    expect(result.site.discovery.sitemap).toBe(`${site.origin}/sitemap.xml`);
    expect(result.site.notes.join(" ")).toMatch(/another origin/);
  });

  it("follows a sitemap index to a gzipped sitemap", async () => {
    const result = await scanSite([], { browser, sitemap: `${site.origin}/sitemap-index.xml`, maxPages: 2 });
    expect(result.pages).toHaveLength(2);
    expect(result.pages.every((p) => p.url.startsWith(site.origin))).toBe(true);
  });

  it("fails with SITEMAP_FAILED when the sitemap can't be read and nothing else is given", async () => {
    await expect(scanSite([], { browser, sitemap: `${site.origin}/nope.xml` })).rejects.toMatchObject({
      code: "SITEMAP_FAILED",
    });
  });
});

describe("headers stay on the target origin", () => {
  let secured: SiteServer;
  let other: SiteServer;
  // Both test servers are on 127.0.0.1. A page served through the header router has no known
  // address space, so Chromium's Local Network Access rules would block its requests to the
  // "other" loopback server before they reach it. Turn that check off here (tests only) so the
  // requests, and their headers, can be seen on the wire.
  let lnaBrowser: Browser;
  const AUTH = "Basic dGVzdDp0ZXN0";
  beforeAll(async () => {
    lnaBrowser = await chromium.launch({ args: ["--disable-features=LocalNetworkAccessChecks"] });
    other = await serveSite();
    secured = await serveSite({
      auth: AUTH,
      routes: {
        "/old-about": (res) => void res.writeHead(301, { location: "/about.html" }).end(),
        "/away": (res) => void res.writeHead(302, { location: `${other.origin}/about.html` }).end(),
        "/third-party.html": (res) =>
          void res
            .writeHead(200, { "content-type": "text/html" })
            .end(`<!doctype html><html lang="en"><title>t</title><img alt="" src="${other.origin}/logo.svg"></html>`),
        "/sitemap-elsewhere.xml": (res) =>
          void res
            .writeHead(200, { "content-type": "application/xml" })
            .end(`<sitemapindex><sitemap><loc>${other.origin}/sitemap.xml</loc></sitemap></sitemapindex>`),
      },
    });
  });
  afterAll(async () => {
    await secured?.close();
    await other?.close();
    await lnaBrowser?.close();
  });
  afterEach(() => {
    other.requests.length = 0;
  });

  it("follows a same-origin redirect with the headers", async () => {
    const result = await scan(`${secured.origin}/old-about`, { browser, headers: { Authorization: AUTH } });
    expect(result.issues.some((i) => i.ruleId === "link-name")).toBe(true);
  });

  it("never sends them to third-party resources", async () => {
    await scan(`${secured.origin}/third-party.html`, { browser: lnaBrowser, headers: { Authorization: AUTH } });
    expect(other.requests.map((r) => r.path)).toContain("/logo.svg");
    expect(other.requests.every((r) => r.headers.authorization === undefined)).toBe(true);
  });

  it("never sends them across a redirect to another origin", async () => {
    await scan(`${secured.origin}/away`, { browser, headers: { Authorization: AUTH } });
    expect(other.requests.map((r) => r.path)).toContain("/about.html");
    expect(other.requests.every((r) => r.headers.authorization === undefined)).toBe(true);
  });

  it("never sends them to a sitemap on another origin", async () => {
    await scanSite([`${secured.origin}/about.html`], {
      browser,
      headers: { Authorization: AUTH },
      sitemap: `${secured.origin}/sitemap-elsewhere.xml`,
      maxPages: 2,
    });
    expect(other.requests.map((r) => r.path)).toContain("/sitemap.xml");
    expect(other.requests.every((r) => r.headers.authorization === undefined)).toBe(true);
  });
});
