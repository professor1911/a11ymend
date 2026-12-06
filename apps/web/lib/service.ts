import { randomBytes } from "node:crypto";
import type { Issue, ScanResult } from "@a11ymend/core";
import { getBrowser } from "./browser";
import { config } from "./config";
import { loadCore } from "./core";
import { checkTarget, TargetError, type TargetErrorCode } from "./ip-policy";
import { JobQueue, QueueFullError } from "./queue";
import { RateLimiter } from "./rate-limit";
import { captureScanError, type ErrorStep } from "./sentry";
import { type ScanRow, Store } from "./store";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

type Job = { url: string };

interface AppState {
  store: Store;
  queue: JobQueue<Job>;
  scanLimiter: RateLimiter;
  feedbackLimiter: RateLimiter;
  maintenance?: NodeJS.Timeout;
}

// Next.js may load this module more than once (route handlers, server components,
// instrumentation), so the shared state lives on globalThis.
const g = globalThis as unknown as { __a11ymendApp?: AppState };

export function app(): AppState {
  if (!g.__a11ymendApp) {
    g.__a11ymendApp = {
      store: new Store(config.databasePath),
      queue: new JobQueue<Job>({
        concurrency: config.maxConcurrent,
        maxWaiting: config.maxQueued,
        timeoutMs: config.scanTimeoutMs,
        run: (id, job, signal) => runJob(id, job.url, signal),
        onError: (id, err) => console.error(`[scan ${id}] unexpected`, err),
      }),
      scanLimiter: new RateLimiter(Math.max(1, config.scansPerHour), HOUR),
      feedbackLimiter: new RateLimiter(Math.max(1, config.feedbackPerHour), HOUR),
    };
  }
  return g.__a11ymendApp;
}

// ---------- submitting ----------

export type SubmitErrorCode = TargetErrorCode | "rate_limited" | "queue_full";

export class SubmitError extends Error {
  readonly code: SubmitErrorCode;
  readonly status: number;
  readonly retryAfterMs: number;
  constructor(code: SubmitErrorCode, message: string, retryAfterMs = 0) {
    super(message);
    this.name = "SubmitError";
    this.code = code;
    this.retryAfterMs = retryAfterMs;
    this.status = { invalid_url: 400, dns_failed: 400, blocked_target: 403, rate_limited: 429, queue_full: 503 }[code];
  }
}

/** Validate, rate-limit and queue a scan. Throws SubmitError. */
export async function submitScan(input: string, ip: string): Promise<{ id: string; position: number }> {
  const { store, queue, scanLimiter } = app();

  if (!scanLimiter.peek(ip).allowed) throw rateLimited(scanLimiter.peek(ip).retryAfterMs);
  const s = queue.stats;
  if (s.running >= config.maxConcurrent && s.waiting >= s.maxWaiting) {
    throw new SubmitError("queue_full", "the scan queue is full, try again in a minute");
  }

  let url: URL;
  try {
    url = await checkTarget(input);
  } catch (err) {
    if (err instanceof TargetError) throw new SubmitError(err.code, err.message);
    throw err;
  }

  const taken = scanLimiter.take(ip);
  if (!taken.allowed) throw rateLimited(taken.retryAfterMs);

  const id = randomBytes(16).toString("base64url");
  store.createScan(id, url.href);
  try {
    return { id, position: queue.enqueue(id, { url: url.href }) };
  } catch (err) {
    if (err instanceof QueueFullError) {
      store.markFailed(id, { code: "QUEUE_FULL", step: "queue", message: err.message });
      throw new SubmitError("queue_full", err.message);
    }
    throw err;
  }
}

function rateLimited(retryAfterMs: number): SubmitError {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return new SubmitError(
    "rate_limited",
    `limit reached: ${config.scansPerHour} scans per hour. try again in ${minutes} min`,
    retryAfterMs,
  );
}

// ---------- running ----------

async function runJob(id: string, url: string, signal: AbortSignal): Promise<void> {
  const { store } = app();
  const started = Date.now();
  store.markRunning(id, started);
  let step: ErrorStep = "launch";
  const { scan, ScanError } = await loadCore();
  try {
    const browser = await getBrowser();
    step = "navigate";
    const result = await scan(url, { browser, signal, timeoutMs: config.scanTimeoutMs });
    step = "report";
    const resultJson = serializeResult(result, config.maxResultBytes);
    store.markDone(id, {
      durationMs: Date.now() - started,
      total: result.summary.total,
      byImpact: result.summary.byImpact,
      byRule: result.summary.byRule,
      needsReview: result.needsReview.length,
      resultJson,
    });
  } catch (err) {
    if (err instanceof ScanError && err.step) step = err.step;
    const code = err instanceof ScanError ? err.code : "INTERNAL";
    const message = err instanceof Error ? err.message : String(err);
    store.markFailed(id, {
      code,
      step,
      message,
      stack: err instanceof Error ? err.stack : undefined,
      durationMs: Date.now() - started,
    });
    // Pages that don't load or are too slow are expected; everything else is our bug.
    const expected = code === "NAVIGATION_FAILED" || code === "ABORTED";
    await captureScanError(err, { step, scanId: id, code, level: expected ? "warning" : "error" });
  }
}

/** JSON for storage. Long HTML snippets are shortened if the result is over the size cap. */
export function serializeResult(result: ScanResult, maxBytes: number): string {
  let json = JSON.stringify(result);
  if (Buffer.byteLength(json) <= maxBytes) return json;
  const cut = (html: string) => (html.length > 300 ? `${html.slice(0, 300)}…` : html);
  const shorten = (i: Issue): Issue => ({ ...i, html: cut(i.html) });
  json = JSON.stringify({
    ...result,
    issues: result.issues.map(shorten),
    needsReview: result.needsReview.map(shorten),
    groups: result.groups.map((gr) => ({ ...gr, example: { ...gr.example, html: cut(gr.example.html) } })),
  });
  if (Buffer.byteLength(json) > maxBytes)
    throw new Error(`result is too large to store (${Buffer.byteLength(json)} bytes)`);
  return json;
}

// ---------- reading ----------

export interface ScanView extends ScanRow {
  /** 1-based position while waiting. */
  position: number | null;
  maxQueued: number;
  result: ScanResult | null;
  /** Safe, short explanation for failed scans. */
  publicError: string | null;
}

export function getScanView(id: string): ScanView | undefined {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return undefined;
  const { store, queue } = app();
  const row = store.getScan(id);
  if (!row) return undefined;
  const q = queue.stateOf(id);
  const json = row.status === "done" ? store.getResultJson(id) : undefined;
  return {
    ...row,
    position: q.state === "waiting" ? q.position : null,
    maxQueued: config.maxQueued,
    result: json ? (JSON.parse(json) as ScanResult) : null,
    publicError: row.status === "failed" ? publicErrorMessage(row.errorCode, row.errorMessage) : null,
  };
}

/** Map stored error details to a short message that is safe to show to anyone. */
export function publicErrorMessage(code: string | null, raw: string | null): string {
  const msg = raw ?? "";
  switch (code) {
    case "NAVIGATION_FAILED": {
      if (/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY|Blocked By Egress Policy/i.test(msg)) {
        return "blocked: the page, or a redirect, points to a private, local or non-standard address";
      }
      const http = /HTTP (\d{3})/.exec(msg);
      if (http) return `could not load the page: the site answered with http ${http[1]}`;
      if (/ERR_NAME_NOT_RESOLVED/i.test(msg)) return "could not load the page: host name not found";
      if (/Timeout|timed out/i.test(msg)) return "could not load the page: it took too long";
      if (/ERR_CERT|SSL/i.test(msg)) return "could not load the page: certificate error";
      return "could not load the page";
    }
    case "ABORTED":
      return `stopped: the ${Math.round(config.scanTimeoutMs / 1000)}s time limit was reached`;
    case "SCAN_FAILED":
      if (/security policy blocked the accessibility checker/i.test(msg)) {
        return "the site's security policy blocked the accessibility checker";
      }
      return "the accessibility check could not run on this page";
    case "INTERRUPTED":
      return "the server restarted before this scan finished. please scan again";
    case "QUEUE_FULL":
      return "the scan queue was full. please try again";
    default:
      return "something went wrong on our side. the error was logged";
  }
}

// ---------- wrong-result reports ----------

export class FeedbackError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "FeedbackError";
    this.status = status;
  }
}

export function addFeedback(
  input: { scanId: string; fingerprint: string; ruleId: string; comment?: string | null },
  ip: string,
): void {
  const { store, feedbackLimiter } = app();
  const view = getScanView(input.scanId);
  if (!view?.result) throw new FeedbackError(404, "scan not found");
  const all = [...view.result.issues, ...view.result.needsReview];
  if (!all.some((i) => i.fingerprint === input.fingerprint && i.ruleId === input.ruleId)) {
    throw new FeedbackError(400, "this issue is not part of the scan");
  }
  const comment = (input.comment ?? "").trim().slice(0, 1000) || null;
  if (!feedbackLimiter.take(ip).allowed) throw new FeedbackError(429, "too many reports, try again later");
  store.addFeedback({
    scanId: input.scanId,
    fingerprint: input.fingerprint,
    ruleId: input.ruleId,
    url: view.url,
    comment,
  });
}

// ---------- maintenance ----------

/** On startup: fail scans interrupted by a restart, then delete old data now and every hour. */
export function startMaintenance(): void {
  const state = app();
  if (state.maintenance) return;
  const interrupted = state.store.failInterrupted();
  if (interrupted) console.warn(`[startup] marked ${interrupted} interrupted scan(s) as failed`);
  const purge = () => {
    const deleted = state.store.deleteOlderThan(Date.now() - config.retentionDays * DAY);
    if (deleted) console.info(`[retention] deleted ${deleted} scan(s) older than ${config.retentionDays} days`);
  };
  purge();
  state.maintenance = setInterval(purge, HOUR);
  state.maintenance.unref();
}
