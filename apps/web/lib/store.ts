import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

/**
 * SQLite storage for scans and wrong-result reports.
 * No full page HTML is stored: only the scan result (element snippets) and counts.
 * Kept free of TypeScript-only runtime syntax so scripts can run it with plain `node`.
 */

export type ScanStatus = "queued" | "running" | "done" | "failed";

export interface ScanRow {
  id: string;
  url: string;
  status: ScanStatus;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  durationMs: number | null;
  total: number | null;
  byImpact: Record<string, number> | null;
  byRule: Record<string, number> | null;
  needsReview: number | null;
  errorCode: string | null;
  errorStep: string | null;
  errorMessage: string | null;
  errorStack: string | null;
}

export interface FeedbackRow {
  id: number;
  scanId: string;
  fingerprint: string;
  ruleId: string;
  url: string;
  comment: string | null;
  createdAt: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS scans (
  id            TEXT PRIMARY KEY,
  url           TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('queued','running','done','failed')),
  created_at    INTEGER NOT NULL,
  started_at    INTEGER,
  finished_at   INTEGER,
  duration_ms   INTEGER,
  total         INTEGER,
  by_impact     TEXT,
  by_rule       TEXT,
  needs_review  INTEGER,
  error_code    TEXT,
  error_step    TEXT,
  error_message TEXT,
  error_stack   TEXT,
  result_json   TEXT
);
CREATE INDEX IF NOT EXISTS scans_created_at ON scans (created_at);
CREATE INDEX IF NOT EXISTS scans_status ON scans (status, created_at);

CREATE TABLE IF NOT EXISTS feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id     TEXT NOT NULL REFERENCES scans (id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  rule_id     TEXT NOT NULL,
  url         TEXT NOT NULL,
  comment     TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_created_at ON feedback (created_at);
`;

const SCAN_COLUMNS = `id, url, status, created_at, started_at, finished_at, duration_ms, total,
  by_impact, by_rule, needs_review, error_code, error_step, error_message, error_stack`;

type RawScan = {
  id: string;
  url: string;
  status: ScanStatus;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  duration_ms: number | null;
  total: number | null;
  by_impact: string | null;
  by_rule: string | null;
  needs_review: number | null;
  error_code: string | null;
  error_step: string | null;
  error_message: string | null;
  error_stack: string | null;
};

function toScan(r: RawScan): ScanRow {
  return {
    id: r.id,
    url: r.url,
    status: r.status,
    createdAt: r.created_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: r.duration_ms,
    total: r.total,
    byImpact: r.by_impact ? JSON.parse(r.by_impact) : null,
    byRule: r.by_rule ? JSON.parse(r.by_rule) : null,
    needsReview: r.needs_review,
    errorCode: r.error_code,
    errorStep: r.error_step,
    errorMessage: r.error_message,
    errorStack: r.error_stack,
  };
}

export class Store {
  db: Database.Database;

  /** @param path a file path, or ":memory:" for tests */
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("busy_timeout = 5000");
    this.db.exec(SCHEMA);
  }

  createScan(id: string, url: string, now: number = Date.now()): void {
    this.db.prepare("INSERT INTO scans (id, url, status, created_at) VALUES (?, ?, 'queued', ?)").run(id, url, now);
  }

  markRunning(id: string, now: number = Date.now()): void {
    this.db.prepare("UPDATE scans SET status = 'running', started_at = ? WHERE id = ?").run(now, id);
  }

  markDone(
    id: string,
    data: {
      durationMs: number;
      total: number;
      byImpact: Record<string, number>;
      byRule: Record<string, number>;
      needsReview: number;
      resultJson: string;
    },
    now: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `UPDATE scans SET status = 'done', finished_at = ?, duration_ms = ?, total = ?, by_impact = ?,
           by_rule = ?, needs_review = ?, result_json = ? WHERE id = ?`,
      )
      .run(
        now,
        data.durationMs,
        data.total,
        JSON.stringify(data.byImpact),
        JSON.stringify(data.byRule),
        data.needsReview,
        data.resultJson,
        id,
      );
  }

  markFailed(
    id: string,
    error: { code: string; step: string; message: string; stack?: string | undefined; durationMs?: number | undefined },
    now: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `UPDATE scans SET status = 'failed', finished_at = ?, duration_ms = ?, error_code = ?, error_step = ?,
           error_message = ?, error_stack = ? WHERE id = ?`,
      )
      .run(now, error.durationMs ?? null, error.code, error.step, error.message, error.stack ?? null, id);
  }

  getScan(id: string): ScanRow | undefined {
    const row = this.db.prepare(`SELECT ${SCAN_COLUMNS} FROM scans WHERE id = ?`).get(id) as RawScan | undefined;
    return row ? toScan(row) : undefined;
  }

  /** The stored ScanResult JSON (string), or undefined. */
  getResultJson(id: string): string | undefined {
    const row = this.db.prepare("SELECT result_json FROM scans WHERE id = ?").get(id) as
      | { result_json: string | null }
      | undefined;
    return row?.result_json ?? undefined;
  }

  recentScans(limit = 50): ScanRow[] {
    const rows = this.db
      .prepare(`SELECT ${SCAN_COLUMNS} FROM scans ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as RawScan[];
    return rows.map(toScan);
  }

  failures(limit = 50): ScanRow[] {
    const rows = this.db
      .prepare(`SELECT ${SCAN_COLUMNS} FROM scans WHERE status = 'failed' ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as RawScan[];
    return rows.map(toScan);
  }

  /** Rules summed over finished scans since `since`, most frequent first. */
  topRules(since: number, limit = 20): { ruleId: string; issues: number; scans: number }[] {
    const rows = this.db
      .prepare("SELECT by_rule FROM scans WHERE status = 'done' AND created_at >= ? AND by_rule IS NOT NULL")
      .all(since) as { by_rule: string }[];
    const totals = new Map<string, { issues: number; scans: number }>();
    for (const r of rows) {
      for (const [ruleId, n] of Object.entries(JSON.parse(r.by_rule) as Record<string, number>)) {
        const t = totals.get(ruleId) ?? { issues: 0, scans: 0 };
        t.issues += n;
        t.scans += 1;
        totals.set(ruleId, t);
      }
    }
    return [...totals.entries()]
      .map(([ruleId, t]) => ({ ruleId, ...t }))
      .sort((a, b) => b.issues - a.issues || a.ruleId.localeCompare(b.ruleId))
      .slice(0, limit);
  }

  counts(since: number): { total: number; done: number; failed: number } {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total, SUM(status = 'done') AS done, SUM(status = 'failed') AS failed
         FROM scans WHERE created_at >= ?`,
      )
      .get(since) as { total: number; done: number | null; failed: number | null };
    return { total: row.total, done: row.done ?? 0, failed: row.failed ?? 0 };
  }

  addFeedback(
    data: { scanId: string; fingerprint: string; ruleId: string; url: string; comment: string | null },
    now: number = Date.now(),
  ): number {
    const info = this.db
      .prepare(
        "INSERT INTO feedback (scan_id, fingerprint, rule_id, url, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(data.scanId, data.fingerprint, data.ruleId, data.url, data.comment, now);
    return Number(info.lastInsertRowid);
  }

  recentFeedback(limit = 50): FeedbackRow[] {
    return this.db
      .prepare(
        `SELECT id, scan_id AS scanId, fingerprint, rule_id AS ruleId, url, comment, created_at AS createdAt
         FROM feedback ORDER BY created_at DESC LIMIT ?`,
      )
      .all(limit) as FeedbackRow[];
  }

  /** Delete scans (and their feedback) older than the cutoff. Returns the number of scans deleted. */
  deleteOlderThan(cutoff: number): number {
    this.db.prepare("DELETE FROM feedback WHERE created_at < ?").run(cutoff);
    return this.db.prepare("DELETE FROM scans WHERE created_at < ?").run(cutoff).changes;
  }

  /** After a restart, scans that were queued or running will never finish. */
  failInterrupted(now: number = Date.now()): number {
    return this.db
      .prepare(
        `UPDATE scans SET status = 'failed', finished_at = ?, error_code = 'INTERRUPTED', error_step = 'queue',
           error_message = 'the server restarted before this scan finished' WHERE status IN ('queued','running')`,
      )
      .run(now).changes;
  }

  close(): void {
    this.db.close();
  }
}
