import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DISCLAIMER, ScanError, scan } from "../src/index";
import { fixture } from "./helpers";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

const rulesOf = (r: Awaited<ReturnType<typeof scan>>) => [...new Set(r.issues.map((i) => i.ruleId))].sort();

describe("scan() on fixtures", () => {
  it("finds no issues on the clean page", async () => {
    const result = await scan(fixture("clean.html"), { browser });
    expect(result.issues).toEqual([]);
    expect(result.summary.total).toBe(0);
  });

  it.each([
    ["missing-alt.html", ["image-alt"], 2],
    ["unlabelled-input.html", ["label"], 1],
    ["low-contrast.html", ["color-contrast"], 1],
    ["empty-link.html", ["link-name"], 1],
  ])("%s -> %j", async (file, expectedRules, expectedCount) => {
    const result = await scan(fixture(file), { browser });
    expect(rulesOf(result)).toEqual(expectedRules);
    expect(result.summary.total).toBe(expectedCount);
  });

  it("finds heading-order when best-practice rules are enabled", async () => {
    const withBp = await scan(fixture("heading-order.html"), { browser, tags: ["wcag2a", "wcag2aa", "best-practice"] });
    expect(rulesOf(withBp)).toContain("heading-order");
    const defaults = await scan(fixture("heading-order.html"), { browser });
    expect(rulesOf(defaults)).not.toContain("heading-order");
  });

  it("returns a complete, well-formed result", async () => {
    const result = await scan(fixture("missing-alt.html"), { browser });
    expect(result.schemaVersion).toBe(1);
    expect(result.tool.name).toBe("a11ymend");
    expect(result.tool.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(result.tool.axeVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(result.target.startsWith("file://")).toBe(true);
    expect(Number.isNaN(Date.parse(result.scannedAt))).toBe(false);
    expect(result.disclaimer).toBe(DISCLAIMER);
    expect(result.summary.byImpact.critical).toBe(2);

    const [issue] = result.issues;
    if (!issue) throw new Error("expected an issue");
    expect(issue.wcag).toContain("1.1.1");
    expect(issue.html).toContain("<img");
    expect(issue.helpUrl).toMatch(/^https:\/\/dequeuniversity\.com\//);
    expect(issue.selector).not.toBe("");
    expect(issue.failureSummary).not.toBe("");
    expect(new Set(result.issues.map((i) => i.fingerprint)).size).toBe(result.issues.length);
  });

  it("produces the same fingerprints on repeat scans", async () => {
    const a = await scan(fixture("missing-alt.html"), { browser });
    const b = await scan(fixture("missing-alt.html"), { browser });
    expect(b.issues.map((i) => i.fingerprint)).toEqual(a.issues.map((i) => i.fingerprint));
  });

  it("respects include/exclude", async () => {
    const excluded = await scan(fixture("missing-alt.html"), { browser, exclude: ["img"] });
    expect(excluded.summary.total).toBe(0);
  });

  it("does not close a browser it did not launch", async () => {
    await scan(fixture("clean.html"), { browser });
    expect(browser.isConnected()).toBe(true);
  });

  it("launches and closes its own browser when none is given", async () => {
    const result = await scan(fixture("empty-link.html"));
    expect(result.summary.total).toBe(1);
  });

  it("rejects with TARGET_NOT_FOUND for a missing file", async () => {
    await expect(scan("nope/missing.html", { browser })).rejects.toMatchObject({
      name: "ScanError",
      code: "TARGET_NOT_FOUND",
    });
  });

  it("rejects with NAVIGATION_FAILED for an unreachable URL", async () => {
    const err = await scan("http://127.0.0.1:9/", { browser, timeoutMs: 5000 }).catch((e) => e);
    expect(err).toBeInstanceOf(ScanError);
    expect(err.code).toBe("NAVIGATION_FAILED");
  });
});

describe("scan() grouping, strict and third-party options", () => {
  it("groups repeated template issues and records config", async () => {
    const result = await scan(fixture("repeated.html"), { browser });
    expect(result.summary.byRule).toEqual({ "label-content-name-mismatch": 5, "link-name": 1 });
    expect(result.groups.map((g) => [g.ruleId, g.count])).toEqual([
      ["label-content-name-mismatch", 5],
      ["link-name", 1],
    ]);
    expect(result.groups[0]?.patterns).toEqual([
      { pattern: "<tr aria-label data-route role tabindex>", count: 4 },
      { pattern: '<a aria-label href class="brand">', count: 1 },
    ]);
    const grouped = result.groups.flatMap((g) => g.fingerprints).sort();
    expect(grouped).toEqual(result.issues.map((i) => i.fingerprint).sort());
    expect(result.config).toMatchObject({ strict: false, ignoreThirdParty: false, exclude: [] });
  });

  it("ignoreThirdParty leaves out widget markup and records the selectors", async () => {
    const result = await scan(fixture("repeated.html"), { browser, ignoreThirdParty: true });
    expect(result.summary.byRule).toEqual({ "label-content-name-mismatch": 5 });
    expect(result.config.ignoreThirdParty).toBe(true);
    expect(result.config.exclude).toContain(".leaflet-control-container");
  });

  it("strict runs best-practice rules", async () => {
    const result = await scan(fixture("heading-order.html"), { browser, strict: true });
    expect(result.issues.map((i) => i.ruleId)).toContain("heading-order");
    expect(result.config.tags).toContain("best-practice");
  });
});

describe("scan() image fix hints", () => {
  it("tells decorative images from content images", async () => {
    const result = await scan(fixture("images.html"), { browser });
    const images = result.issues.filter((i) => i.ruleId === "image-alt");
    const byId = Object.fromEntries(images.map((i) => [i.selector.replace("#", ""), i.fix]));
    expect(Object.keys(byId).sort()).toEqual(["blank", "border", "linked", "photo", "pixel", "spacer"]);
    for (const id of ["pixel", "spacer", "border", "blank"]) {
      expect(byId[id], id).toMatchObject({ type: "mark-decorative", suggestion: 'alt=""' });
    }
    expect(byId.photo?.type).toBe("describe-image");
    expect(byId.linked?.type).toBe("describe-image");
    expect(byId.linked?.reason).toContain("link");

    expect(result.groups.map((g) => [g.ruleId, g.fixType, g.count])).toEqual([
      ["image-alt", "mark-decorative", 4],
      ["image-alt", "describe-image", 2],
      // The link around the tiny image has no name either.
      ["link-name", "link-name", 1],
    ]);
  });

  it("leaves other rules without a fix hint", async () => {
    const result = await scan(fixture("unlabelled-input.html"), { browser });
    expect(result.issues[0]?.fix).toBeUndefined();
    expect(result.groups[0]?.fixType).toBe("label");
  });
});

describe("scan() headers and abort", () => {
  const page = "<!doctype html><html lang=en><head><title>t</title></head><body><main><h1>ok</h1></main></body></html>";
  let server: Server;
  let base = "";
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/hang") return; // never responds
      if (req.url === "/private" && req.headers.authorization !== "Basic Y2k6Y2k=") {
        res.writeHead(401).end();
        return;
      }
      res.writeHead(200, { "content-type": "text/html" }).end(page);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  it("sends extra headers", async () => {
    await expect(scan(`${base}/private`, { browser })).rejects.toMatchObject({ code: "NAVIGATION_FAILED" });
    const result = await scan(`${base}/private`, { browser, headers: { Authorization: "Basic Y2k6Y2k=" } });
    expect(result.summary.total).toBe(0);
  });

  it("rejects with ABORTED when the signal is already aborted", async () => {
    const err = await scan(`${base}/`, { browser, signal: AbortSignal.abort(new Error("too slow")) }).catch((e) => e);
    expect(err).toMatchObject({ name: "ScanError", code: "ABORTED", step: "launch" });
  });

  it("stops a hanging navigation and reports the step", async () => {
    const started = Date.now();
    const err = await scan(`${base}/hang`, { browser, signal: AbortSignal.timeout(500) }).catch((e) => e);
    expect(err).toMatchObject({ code: "ABORTED", step: "navigate" });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("tags navigation errors with their step", async () => {
    const err = await scan("http://127.0.0.1:9/", { browser, timeoutMs: 5000 }).catch((e) => e);
    expect(err).toMatchObject({ code: "NAVIGATION_FAILED", step: "navigate" });
  });
});

describe("scan() on pages with a strict Content Security Policy", () => {
  const STRICT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'";
  const doc = (body: string) =>
    `<!doctype html><html lang="en"><head><title>csp</title></head><body><main><h1>CSP</h1>${body}</main></body></html>`;
  let server: Server;
  let base = "";
  beforeAll(async () => {
    server = createServer((req, res) => {
      const pages: Record<string, string> = {
        "/": doc('<img src="/photo.png" width="200" height="150">'),
        "/frame": doc('<iframe title="inner" src="/inner"></iframe>'),
        "/inner": doc('<img src="/inner.png" width="200" height="150">'),
      };
      const body = pages[req.url ?? ""];
      if (!body) return void res.writeHead(404).end();
      // No 'unsafe-inline' and no 'unsafe-eval': inline <script> injection is blocked.
      res.writeHead(200, { "content-type": "text/html", "content-security-policy": STRICT_CSP }).end(body);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  it("still runs axe and finds the known issue", async () => {
    const result = await scan(`${base}/`, { browser });
    expect(result.issues.map((i) => i.ruleId)).toEqual(["image-alt"]);
  });

  it("checks inside same-origin iframes too", async () => {
    const result = await scan(`${base}/frame`, { browser });
    const img = result.issues.find((i) => i.ruleId === "image-alt");
    expect(img?.selector).toContain(" >>> ");
  });
});
