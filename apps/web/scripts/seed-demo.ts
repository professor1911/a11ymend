/**
 * Seeds the database with two demo scans so CI can check the results pages for
 * accessibility issues without scanning the internet:
 *   /scans/demo-done    a finished scan of fixtures/repeated.html + fixtures/images.html
 *   /scans/demo-failed  a failed scan
 * Usage: DATABASE_PATH=./data/ci.db node scripts/seed-demo.ts
 */
import { fileURLToPath } from "node:url";
import { groupIssues, type ScanResult, scan, summarize } from "@a11ymend/core";
import { Store } from "../lib/store.ts";

const fixture = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));

const a = await scan(fixture("repeated.html"), { strict: true });
const b = await scan(fixture("images.html"));
const issues = [...a.issues, ...b.issues];
const needsReview = [...a.needsReview, ...b.needsReview];
const result: ScanResult = {
  ...a,
  target: "https://demo.example/",
  summary: summarize(issues),
  issues,
  groups: groupIssues(issues),
  needsReview,
};

const store = new Store(process.env.DATABASE_PATH || "./data/a11ymend.db");
store.db.prepare("DELETE FROM scans WHERE id IN ('demo-done', 'demo-failed')").run();
const now = Date.now();
store.createScan("demo-done", result.target, now);
store.markDone("demo-done", {
  durationMs: 4200,
  total: result.summary.total,
  byImpact: result.summary.byImpact,
  byRule: result.summary.byRule,
  needsReview: result.needsReview.length,
  resultJson: JSON.stringify(result),
});
store.createScan("demo-failed", "https://unreachable.demo.example/", now);
store.markFailed("demo-failed", {
  code: "NAVIGATION_FAILED",
  step: "navigate",
  message: "Could not load https://unreachable.demo.example/: net::ERR_NAME_NOT_RESOLVED",
  durationMs: 1300,
});
store.addFeedback({
  scanId: "demo-done",
  fingerprint: result.issues[0]?.fingerprint ?? "",
  ruleId: result.issues[0]?.ruleId ?? "",
  url: result.target,
  comment: "demo report",
});
store.close();
console.log(`seeded demo-done (${result.summary.total} issues) and demo-failed`);
