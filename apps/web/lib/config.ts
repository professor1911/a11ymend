/** All runtime settings, read from environment variables. See apps/web/README.md. */
function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  return n;
}

export const config = {
  databasePath: process.env.DATABASE_PATH || "./data/a11ymend.db",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  /** Allow /admin over plain http (local dev and CI only). */
  adminAllowHttp: process.env.ADMIN_ALLOW_HTTP === "1",
  sentryDsn: process.env.SENTRY_DSN || "",
  /** Header that carries the real client IP: "fly-client-ip", "x-forwarded-for" or "none". */
  clientIpHeader: (process.env.CLIENT_IP_HEADER || "fly-client-ip").toLowerCase(),
  /** With x-forwarded-for: how many trusted proxies append to the header (1 = take the last entry). */
  trustedProxyHops: int("TRUSTED_PROXY_HOPS", 1),
  scansPerHour: int("RATE_LIMIT_SCANS_PER_HOUR", 5),
  feedbackPerHour: int("RATE_LIMIT_FEEDBACK_PER_HOUR", 30),
  maxConcurrent: int("MAX_CONCURRENT_SCANS", 2),
  maxQueued: int("MAX_QUEUED_SCANS", 20),
  scanTimeoutMs: int("SCAN_TIMEOUT_MS", 30_000),
  retentionDays: int("RETENTION_DAYS", 30),
  /** Largest result JSON kept per scan. */
  maxResultBytes: 2 * 1024 * 1024,
  sourceUrl: "https://github.com/professor1911/a11ymend",
};
