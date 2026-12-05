import { describe, expect, it } from "vitest";
import type { ImageFacts, Issue } from "../src/index";
import {
  classifyImage,
  DEFAULT_TAGS,
  elementPattern,
  fingerprint,
  groupIssues,
  pageKey,
  resolveConfig,
  resolveTarget,
  ScanError,
  sortIssues,
  summarize,
  THIRD_PARTY_SELECTORS,
  wcagCriteria,
} from "../src/index";
import { fixture } from "./helpers";

describe("wcagCriteria", () => {
  it("maps axe tags to success criteria and skips level tags", () => {
    expect(wcagCriteria(["cat.text-alternatives", "wcag2a", "wcag111", "wcag1410", "wcag21aa", "section508"])).toEqual([
      "1.1.1",
      "1.4.10",
    ]);
  });
});

describe("fingerprint", () => {
  it("is stable, short, and ignores whitespace differences in selectors", () => {
    const a = fingerprint("image-alt", "main > img", "/shop");
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint("image-alt", "main  >   img ", "/shop")).toBe(a);
  });
  it("changes when rule, selector or page changes", () => {
    const a = fingerprint("image-alt", "img", "/");
    expect(fingerprint("label", "img", "/")).not.toBe(a);
    expect(fingerprint("image-alt", "img:nth-child(2)", "/")).not.toBe(a);
    expect(fingerprint("image-alt", "img", "/about")).not.toBe(a);
  });
});

describe("resolveTarget", () => {
  it("keeps http(s) URLs", () => {
    expect(resolveTarget("https://example.com/a?b=1").href).toBe("https://example.com/a?b=1");
  });
  it("adds https:// to bare hostnames", () => {
    expect(resolveTarget("example.com").href).toBe("https://example.com/");
    expect(resolveTarget("shop.example.co.uk/products").href).toBe("https://shop.example.co.uk/products");
  });
  it("turns existing files into file:// URLs", () => {
    const url = resolveTarget(fixture("clean.html"));
    expect(url.protocol).toBe("file:");
    expect(pageKey(url)).toBe("clean.html");
  });
  it("throws TARGET_NOT_FOUND for a missing .html file", () => {
    try {
      resolveTarget("does-not-exist.html");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ScanError);
      expect((err as ScanError).code).toBe("TARGET_NOT_FOUND");
    }
  });
  it("throws INVALID_TARGET for empty input", () => {
    expect(() => resolveTarget("  ")).toThrow(ScanError);
  });
  it("uses only the path for web page keys, so staging and prod match", () => {
    expect(pageKey(new URL("https://staging.example.com/cart?x=1"))).toBe("/cart");
    expect(pageKey(new URL("https://example.com/cart"))).toBe("/cart");
  });
});

describe("sortIssues / summarize", () => {
  const make = (ruleId: string, impact: Issue["impact"], selector = "x"): Issue => ({
    fingerprint: fingerprint(ruleId, selector, "/"),
    ruleId,
    impact,
    wcag: [],
    description: "",
    helpUrl: "",
    selector,
    html: "",
    failureSummary: "",
  });
  const issues = [make("b", "minor"), make("a", "critical"), make("c", "serious"), make("a", "minor", "y")];

  it("sorts most severe first", () => {
    expect(sortIssues(issues).map((i) => i.impact)).toEqual(["critical", "serious", "minor", "minor"]);
  });
  it("counts by impact and rule", () => {
    expect(summarize(issues)).toEqual({
      total: 4,
      byImpact: { minor: 2, moderate: 0, serious: 1, critical: 1 },
      byRule: { a: 2, b: 1, c: 1 },
    });
  });
});

describe("elementPattern", () => {
  it("keeps tag, attribute names and sorted classes, drops values and text", () => {
    expect(
      elementPattern('<tr data-route="pune" tabindex="0" role="button" aria-label="Pune"><td>Pune</td></tr>'),
    ).toBe("<tr aria-label data-route role tabindex>");
    expect(elementPattern('<li class="ride  featured ride">')).toBe('<li class="featured ride">');
    expect(elementPattern("<A HREF='/x' disabled>")).toBe("<a disabled href>");
    expect(elementPattern("<br>")).toBe("<br>");
  });
  it("gives template-rendered elements the same pattern", () => {
    expect(elementPattern('<tr data-route="a" aria-label="A">')).toBe(
      elementPattern('<tr aria-label="B" data-route="b">'),
    );
  });
});

describe("groupIssues", () => {
  const issue = (selector: string, html: string, ruleId = "label-content-name-mismatch"): Issue => ({
    fingerprint: fingerprint(ruleId, selector, "/"),
    ruleId,
    impact: "serious",
    wcag: ["2.5.3"],
    description: "d",
    helpUrl: "h",
    selector,
    html,
    failureSummary: "f",
  });

  it("groups by rule, with an element-pattern breakdown", () => {
    const groups = groupIssues([
      issue("tr:nth-child(1)", '<tr role="button" aria-label="A">'),
      issue(".brand", '<a class="brand" aria-label="Home">'),
      issue("tr:nth-child(2)", '<tr role="button" aria-label="B">'),
      issue("tr:nth-child(3)", '<tr role="button" aria-label="C">'),
      issue("li", '<li class="ride">', "listitem"),
    ]);
    expect(groups.map((g) => [g.ruleId, g.fixType, g.count])).toEqual([
      ["label-content-name-mismatch", "label-content-name-mismatch", 4],
      ["listitem", "listitem", 1],
    ]);
    expect(groups[0]?.patterns).toEqual([
      { pattern: "<tr aria-label role>", count: 3 },
      { pattern: '<a aria-label class="brand">', count: 1 },
    ]);
    expect(groups[0]?.fingerprints).toHaveLength(4);
    expect(groups[0]?.example.selector).toBe("tr:nth-child(1)");
    expect(groups[0]?.key).toMatch(/^[0-9a-f]{16}$/);
  });

  it("puts images with different attributes in one group, split only by fix type", () => {
    const img = (sel: string, html: string, type?: "mark-decorative" | "describe-image"): Issue => ({
      ...issue(sel, html, "image-alt"),
      ...(type ? { fix: { type, suggestion: "s", reason: "r" } } : {}),
    });
    const groups = groupIssues([
      img("#a", '<img src="a.png" width="10">', "describe-image"),
      img("#b", '<img src="b.png" class="hero">', "describe-image"),
      img("#c", '<img src="spacer.gif" width="1" height="1">', "mark-decorative"),
      img("#d", '<img src="d.png" border="0">', "describe-image"),
    ]);
    expect(groups.map((g) => [g.fixType, g.count, g.patterns.length, g.suggestion])).toEqual([
      ["describe-image", 3, 3, "s"],
      ["mark-decorative", 1, 1, "s"],
    ]);
  });
});

describe("classifyImage", () => {
  const base: ImageFacts = {
    fileName: "photo.jpg",
    renderedWidth: 300,
    renderedHeight: 200,
    naturalWidth: 600,
    naturalHeight: 400,
    widthAttr: null,
    heightAttr: null,
    onlyContentOfControl: false,
  };
  const type = (over: Partial<ImageFacts>) => classifyImage({ ...base, ...over }).type;

  it("treats normal images as content", () => {
    expect(classifyImage(base)).toMatchObject({ type: "describe-image" });
  });
  it("spots tiny, thin and spacer-named images as decorative", () => {
    expect(type({ naturalWidth: 1, naturalHeight: 1 })).toBe("mark-decorative");
    expect(type({ renderedWidth: 600, renderedHeight: 2, naturalWidth: 0, naturalHeight: 0 })).toBe("mark-decorative");
    expect(type({ widthAttr: 1, heightAttr: 1, renderedWidth: 0, renderedHeight: 0, naturalWidth: 0 })).toBe(
      "mark-decorative",
    );
    expect(type({ fileName: "blank_5x5.gif" })).toBe("mark-decorative");
    expect(type({ fileName: "spacer.gif" })).toBe("mark-decorative");
    expect(type({ fileName: "border-top.png" })).toBe("mark-decorative");
  });
  it("does not match words that only contain a decorative name", () => {
    expect(type({ fileName: "online-store.jpg" })).toBe("describe-image");
    expect(type({ fileName: "clearance-sale.png" })).toBe("describe-image");
    expect(type({ fileName: "dotcom.png" })).toBe("describe-image");
  });
  it("never marks the only content of a link or button as decorative", () => {
    expect(type({ naturalWidth: 1, naturalHeight: 1, onlyContentOfControl: true })).toBe("describe-image");
  });
  it("gives the suggestion and a reason", () => {
    const hint = classifyImage({ ...base, naturalWidth: 1, naturalHeight: 1 });
    expect(hint.suggestion).toBe('alt=""');
    expect(hint.reason).toContain("1×1");
  });
});

describe("resolveConfig", () => {
  it("uses WCAG defaults", () => {
    expect(resolveConfig()).toEqual({
      tags: DEFAULT_TAGS,
      include: [],
      exclude: [],
      strict: false,
      ignoreThirdParty: false,
    });
  });
  it("strict adds best-practice once", () => {
    expect(resolveConfig({ strict: true }).tags).toEqual([...DEFAULT_TAGS, "best-practice"]);
    expect(resolveConfig({ strict: true, tags: ["wcag2a", "best-practice"] }).tags).toEqual([
      "wcag2a",
      "best-practice",
    ]);
  });
  it("ignoreThirdParty adds the built-in selectors to user excludes", () => {
    const c = resolveConfig({ exclude: ["#chat"], ignoreThirdParty: true });
    expect(c.exclude).toEqual(["#chat", ...THIRD_PARTY_SELECTORS]);
  });
});
