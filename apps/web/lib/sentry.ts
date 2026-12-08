import { config } from "./config";

/**
 * Optional Sentry error tracking: active only when SENTRY_DSN is set.
 * Sentry keeps its client on globalThis, so init in instrumentation.ts
 * is visible to captures from route handlers and server components.
 */
export async function initSentry(): Promise<void> {
  if (!config.sentryDsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({
    dsn: config.sentryDsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    tracesSampleRate: 0,
  });
}

export type ErrorStep = "queue" | "launch" | "discover" | "navigate" | "axe-run" | "report";

export async function captureScanError(
  err: unknown,
  tags: { step: ErrorStep; scanId: string; code: string; level: "warning" | "error" },
): Promise<void> {
  if (!config.sentryDsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.withScope((scope) => {
    scope.setTag("scan.step", tags.step);
    scope.setTag("scan.id", tags.scanId);
    scope.setTag("scan.error_code", tags.code);
    scope.setLevel(tags.level);
    Sentry.captureException(err);
  });
}
