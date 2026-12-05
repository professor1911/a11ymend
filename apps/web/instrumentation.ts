/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initSentry } = await import("./lib/sentry");
  await initSentry();
  const { startMaintenance } = await import("./lib/service");
  startMaintenance();
}

/** Report errors from server components and route handlers to Sentry (if configured). */
export async function onRequestError(...args: unknown[]) {
  if (!process.env.SENTRY_DSN || process.env.NEXT_RUNTIME !== "nodejs") return;
  const Sentry = await import("@sentry/nextjs");
  (Sentry.captureRequestError as (...a: unknown[]) => void)(...args);
}
