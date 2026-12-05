import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISCLAIMER, type ScanResult, summarize } from "@a11ymend/core";
import { afterEach, describe, expect, it } from "vitest";
import { toJsonReport, writeJsonReport } from "../src/index";

const result: ScanResult = {
  schemaVersion: 1,
  tool: { name: "a11ymend", version: "0.1.0", axeVersion: "4.0.0" },
  target: "https://example.com/",
  scannedAt: "2026-01-01T00:00:00.000Z",
  durationMs: 10,
  config: { tags: ["wcag2a"], include: [], exclude: [], strict: false, ignoreThirdParty: false },
  summary: summarize([]),
  issues: [],
  groups: [],
  needsReview: [],
  disclaimer: DISCLAIMER,
};

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("JSON report", () => {
  it("round-trips the result and ends with a newline", () => {
    const text = toJsonReport(result);
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text)).toEqual(result);
    expect(text).toContain('\n  "schemaVersion": 1');
  });

  it("can write compact JSON", () => {
    expect(toJsonReport(result, { pretty: false }).trim().includes("\n")).toBe(false);
  });

  it("writes to disk, creating folders", async () => {
    dir = await mkdtemp(join(tmpdir(), "a11ymend-"));
    const path = await writeJsonReport(result, join(dir, "nested", "report.json"));
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(result);
  });
});
