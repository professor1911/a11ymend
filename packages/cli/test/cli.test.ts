import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters as plain } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_ERROR, EXIT_ISSUES, EXIT_OK, isDirectRun, run } from "../src/index";

const fixture = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));

async function cli(...args: string[]) {
  let stdout = "";
  let stderr = "";
  const code = await run(args, { stdout: (t) => (stdout += t), stderr: (t) => (stderr += t) });
  return { code, stdout: plain(stdout), stderr: plain(stderr) };
}

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("a11ymend scan", () => {
  it("exits 0 and says so on a clean page", async () => {
    const { code, stdout } = await cli("scan", fixture("clean.html"));
    expect(code).toBe(EXIT_OK);
    expect(stdout).toContain("No automatically detectable issues");
    expect(stdout).toContain("manual testing");
  });

  it("exits 1 when issues are found, and prints a summary", async () => {
    const { code, stdout } = await cli("scan", fixture("missing-alt.html"));
    expect(code).toBe(EXIT_ISSUES);
    expect(stdout).toContain("image-alt");
    expect(stdout).toMatch(/2 issues/);
  });

  it("writes a JSON report with --output", async () => {
    dir = await mkdtemp(join(tmpdir(), "a11ymend-cli-"));
    const out = join(dir, "report.json");
    const { code } = await cli("scan", fixture("unlabelled-input.html"), "--output", out);
    expect(code).toBe(EXIT_ISSUES);
    const json = JSON.parse(await readFile(out, "utf8"));
    expect(json.schemaVersion).toBe(1);
    expect(json.issues[0].ruleId).toBe("label");
    expect(json.disclaimer).toMatch(/manual testing/);
  });

  it("--fail-on sets the threshold (color-contrast is 'serious')", async () => {
    expect((await cli("scan", fixture("low-contrast.html"), "--fail-on", "serious")).code).toBe(EXIT_ISSUES);
    expect((await cli("scan", fixture("low-contrast.html"), "--fail-on", "critical")).code).toBe(EXIT_OK);
    expect((await cli("scan", fixture("low-contrast.html"), "--fail-on", "none")).code).toBe(EXIT_OK);
  });

  it("--tags changes which rules run", async () => {
    const { stdout } = await cli("scan", fixture("heading-order.html"), "--tags", "wcag2a,wcag2aa,best-practice");
    expect(stdout).toContain("heading-order");
  });

  it("--quiet prints nothing on success", async () => {
    const { code, stdout } = await cli("scan", fixture("clean.html"), "--quiet");
    expect(code).toBe(EXIT_OK);
    expect(stdout).toBe("");
  });

  it("exits 2 with a clear message for a missing file", async () => {
    const { code, stderr } = await cli("scan", "missing-page.html");
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("TARGET_NOT_FOUND");
  });

  it("exits 2 for bad options", async () => {
    expect((await cli("scan", fixture("clean.html"), "--fail-on", "huge")).code).toBe(EXIT_ERROR);
    expect((await cli("scan", fixture("clean.html"), "--timeout", "-5")).code).toBe(EXIT_ERROR);
    expect((await cli("scan")).code).toBe(EXIT_ERROR);
  });

  it("--version and --help exit 0", async () => {
    const v = await cli("--version");
    expect(v.code).toBe(EXIT_OK);
    expect(v.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    const h = await cli("scan", "--help");
    expect(h.code).toBe(EXIT_OK);
    expect(h.stdout).toContain("--fail-on");
    expect(h.stdout).toContain("npx a11ymend scan https://example.com");
    const main = await cli("--help");
    expect(main.stdout).toContain("npx playwright install chromium");
    expect(main.stdout).toContain("npx a11ymend scan <url>");
  });
});

describe("a11ymend scan: grouping and scope flags", () => {
  it("shows repeated issues once per group", async () => {
    const { stdout } = await cli("scan", fixture("repeated.html"));
    expect(stdout).toContain("6 issues in 2 groups");
    expect(stdout).toMatch(/4× <tr aria-label data-route role tabindex>/);
    expect(stdout.match(/label-content-name-mismatch/g)).toHaveLength(1);
  });

  it("--strict adds best-practice rules", async () => {
    expect((await cli("scan", fixture("heading-order.html"))).code).toBe(EXIT_OK);
    const strict = await cli("scan", fixture("heading-order.html"), "--strict");
    expect(strict.code).toBe(EXIT_ISSUES);
    expect(strict.stdout).toContain("heading-order");
    expect(strict.stdout).toContain("strict");
  });

  it("--exclude is repeatable and shown in the output", async () => {
    const { stdout } = await cli("scan", fixture("repeated.html"), "--exclude", "table", "--exclude", ".brand");
    expect(stdout).toContain("Excluded: table, .brand");
    expect(stdout).toContain("1 issue in 1 group");
  });

  it("--ignore-third-party drops known widgets and says so", async () => {
    dir = await mkdtemp(join(tmpdir(), "a11ymend-cli-"));
    const out = join(dir, "r.json");
    const { stdout } = await cli("scan", fixture("repeated.html"), "--ignore-third-party", "-o", out);
    expect(stdout).not.toContain("link-name");
    expect(stdout).toContain("third-party widgets were left out");
    const json = JSON.parse(await readFile(out, "utf8"));
    expect(json.config.ignoreThirdParty).toBe(true);
    expect(json.groups).toHaveLength(1);
  });
});

describe("a11ymend scan: image fix hints", () => {
  it("shows decorative and content images as two lines under one rule", async () => {
    const { stdout } = await cli("scan", fixture("images.html"));
    expect(stdout).toContain("7 issues in 3 groups"); // 6 image-alt + 1 link-name
    expect(stdout).toContain("image-alt ×6");
    expect(stdout).toMatch(/4× likely decorative → alt=""/);
    expect(stdout).toMatch(/2× needs alt text that describes the image/);
    expect(stdout.match(/image-alt/g)).toHaveLength(1);
  });
});

describe("isDirectRun", () => {
  it("is true only for the script Node was started with", () => {
    const self = fileURLToPath(import.meta.url);
    expect(isDirectRun(import.meta.url, self)).toBe(true);
    expect(isDirectRun(import.meta.url, fixture("clean.html"))).toBe(false);
    expect(isDirectRun(import.meta.url, undefined)).toBe(false);
    expect(isDirectRun(import.meta.url, "does/not/exist.js")).toBe(false);
  });
});

describe("a11ymend scan --header", () => {
  it("rejects malformed headers with exit 2", async () => {
    const { code, stderr } = await cli("scan", fixture("clean.html"), "--header", "no-colon");
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Name: value");
  });
  it("accepts repeated headers", async () => {
    const { code } = await cli("scan", fixture("clean.html"), "-H", "X-A: 1", "-H", "Authorization: Basic eDp5");
    expect(code).toBe(EXIT_OK);
  });
});
