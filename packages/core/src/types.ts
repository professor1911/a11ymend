import type { Browser } from "playwright";

/** axe-core impact levels, from least to most severe. */
export type Impact = "minor" | "moderate" | "serious" | "critical";

/** Ordered from least to most severe. Useful for thresholds and sorting. */
export const IMPACTS: readonly Impact[] = ["minor", "moderate", "serious", "critical"] as const;

export interface ScanOptions {
  /**
   * axe-core rule tags to run.
   * @default ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]
   */
  tags?: string[];
  /** CSS selectors that limit the scan to part of the page. */
  include?: string[];
  /** CSS selectors to leave out of the scan. */
  exclude?: string[];
  /**
   * Also run axe-core best-practice rules (e.g. heading-order, landmarks).
   * These are not WCAG failures but often matter to users. @default false
   */
  strict?: boolean;
  /**
   * Leave out well-known third-party widgets (see THIRD_PARTY_SELECTORS), such as
   * map controls. You are still responsible for the accessibility of embedded
   * widgets; this only narrows the scan to code you control. @default false
   */
  ignoreThirdParty?: boolean;
  /** Extra HTTP headers sent with every request of the scan, e.g. { Authorization: "Basic …" }. */
  headers?: Record<string, string>;
  /** Stops the scan (rejects with a ScanError of code "ABORTED"). Use it for an overall time limit. */
  signal?: AbortSignal;
  /** Page load timeout in milliseconds. @default 30000 */
  timeoutMs?: number;
  /** @default { width: 1280, height: 800 } */
  viewport?: { width: number; height: number };
  /**
   * A Playwright browser to reuse across scans. If omitted, a headless
   * Chromium is launched for this scan and closed afterwards.
   *
   * scan() always creates its own context on this browser, with `bypassCSP: true`, so sites with
   * a strict Content-Security-Policy can be checked. If you run axe-core yourself in your own
   * context or page, create that context with `bypassCSP: true` too, and inject axe with
   * `frame.evaluate(axe.source)` rather than `page.addScriptTag`, which CSP blocks.
   */
  browser?: Browser;
}

/** One failing element for one rule. */
export interface Issue {
  /** Stable hash of ruleId + selector + page path. Used to compare scans (e.g. "new issues only" in CI). */
  fingerprint: string;
  /** axe-core rule id, e.g. "image-alt". */
  ruleId: string;
  impact: Impact;
  /** WCAG success criteria, e.g. ["1.1.1"]. Empty for best-practice rules. */
  wcag: string[];
  description: string;
  helpUrl: string;
  /** CSS selector of the element. Frames / shadow roots are joined with " >>> ". */
  selector: string;
  /** HTML snippet of the element. */
  html: string;
  failureSummary: string;
  /** How this issue should probably be fixed, when a11ymend can tell (e.g. decorative vs. content images). */
  fix?: FixHint;
}

/**
 * Known fix types. Issues without a hint use their ruleId as fix type.
 * - `mark-decorative`: the image looks decorative (spacer, border, tiny); the fix is `alt=""`.
 * - `describe-image`: the image looks like content; it needs alt text describing it.
 */
export type FixType = "mark-decorative" | "describe-image";

export interface FixHint {
  type: FixType;
  /** The concrete change, e.g. `alt=""`. */
  suggestion: string;
  /** Why a11ymend chose this, e.g. "rendered at 1×1 px". A heuristic: check before applying. */
  reason: string;
}

export interface ScanSummary {
  total: number;
  byImpact: Record<Impact, number>;
  byRule: Record<string, number>;
}

export interface ScanResult {
  schemaVersion: 1;
  tool: { name: string; version: string; axeVersion: string };
  /** The resolved URL that was scanned (http(s):// or file://). */
  target: string;
  /** ISO 8601 timestamp. */
  scannedAt: string;
  durationMs: number;
  /** What was scanned and how, so the report shows exactly what was (and was not) checked. */
  config: ScanConfig;
  /** Counts for `issues` only (not `needsReview`). */
  summary: ScanSummary;
  /** Confirmed failures, most severe first. */
  issues: Issue[];
  /** `issues` grouped by rule and fix type. Each group lists its element patterns. */
  groups: IssueGroup[];
  /** Items axe could not decide automatically. A person needs to check these. */
  needsReview: Issue[];
  disclaimer: string;
}

export interface ScanConfig {
  tags: string[];
  include: string[];
  /** All excluded selectors, including built-in third-party ones when `ignoreThirdParty` is on. */
  exclude: string[];
  strict: boolean;
  ignoreThirdParty: boolean;
}

/** Issues that share a rule and a fix type, so one kind of fix covers them all. */
export interface IssueGroup {
  /** Stable hash of ruleId + fixType. */
  key: string;
  ruleId: string;
  /** A FixType when a hint exists, otherwise the ruleId. */
  fixType: string;
  /** Shared suggestion from the fix hint, if any (e.g. `alt=""`). */
  suggestion?: string;
  impact: Impact;
  wcag: string[];
  description: string;
  helpUrl: string;
  count: number;
  /**
   * Breakdown by element pattern (tag, attribute names and classes, ignoring values and text),
   * largest first. Elements from one template share a pattern, e.g. `<tr aria-label data-route role>`.
   */
  patterns: { pattern: string; count: number }[];
  /** The first issue in the group, as an example. */
  example: { selector: string; html: string; reason?: string };
  /** Fingerprints of all issues in this group. */
  fingerprints: string[];
}

export type ScanErrorCode =
  | "INVALID_TARGET"
  | "TARGET_NOT_FOUND"
  | "BROWSER_NOT_INSTALLED"
  | "NAVIGATION_FAILED"
  | "SCAN_FAILED"
  | "ABORTED";

/** Where a scan was when it failed. Useful for error tracking. */
export type ScanStep = "launch" | "navigate" | "axe-run";

export class ScanError extends Error {
  readonly code: ScanErrorCode;
  /** The step the scan was in, when known. */
  readonly step: ScanStep | undefined;
  constructor(code: ScanErrorCode, message: string, options?: { cause?: unknown; step?: ScanStep }) {
    super(message, options);
    this.name = "ScanError";
    this.code = code;
    this.step = options?.step;
  }
}
