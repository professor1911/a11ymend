import { describe, expect, it } from "vitest";
import { Store } from "../lib/store";

const DAY = 86_400_000;

describe("Store", () => {
  it("tracks a scan from queued to done, with counts and result", () => {
    const s = new Store(":memory:");
    s.createScan("a", "https://example.com/", 1000);
    s.markRunning("a", 1100);
    s.markDone(
      "a",
      {
        durationMs: 900,
        total: 3,
        byImpact: { critical: 1, serious: 2, moderate: 0, minor: 0 },
        byRule: { "image-alt": 1, label: 2 },
        needsReview: 1,
        resultJson: '{"ok":1}',
      },
      2000,
    );
    expect(s.getScan("a")).toMatchObject({ status: "done", durationMs: 900, total: 3, byRule: { label: 2 } });
    expect(s.getResultJson("a")).toBe('{"ok":1}');
    expect(s.topRules(0)).toEqual([
      { ruleId: "label", issues: 2, scans: 1 },
      { ruleId: "image-alt", issues: 1, scans: 1 },
    ]);
  });

  it("stores failures with step and stack, lists them", () => {
    const s = new Store(":memory:");
    s.createScan("f", "https://x.example/");
    s.markFailed("f", { code: "NAVIGATION_FAILED", step: "navigate", message: "boom", stack: "Error: boom\n at x" });
    expect(s.failures()[0]).toMatchObject({ id: "f", errorStep: "navigate", errorStack: "Error: boom\n at x" });
  });

  it("deletes scans and reports after the retention period", () => {
    const s = new Store(":memory:");
    const now = 100 * DAY;
    s.createScan("old", "https://a.example/", now - 31 * DAY);
    s.createScan("new", "https://b.example/", now - 1 * DAY);
    s.addFeedback({ scanId: "old", fingerprint: "f", ruleId: "r", url: "u", comment: null }, now - 31 * DAY);
    s.addFeedback({ scanId: "new", fingerprint: "f", ruleId: "r", url: "u", comment: "hi" }, now);
    expect(s.deleteOlderThan(now - 30 * DAY)).toBe(1);
    expect(s.getScan("old")).toBeUndefined();
    expect(s.recentFeedback().map((f) => f.scanId)).toEqual(["new"]);
  });

  it("marks interrupted scans as failed on startup", () => {
    const s = new Store(":memory:");
    s.createScan("q", "https://a.example/");
    s.createScan("r", "https://b.example/");
    s.markRunning("r");
    expect(s.failInterrupted()).toBe(2);
    expect(s.getScan("q")).toMatchObject({ status: "failed", errorCode: "INTERRUPTED" });
  });
});
