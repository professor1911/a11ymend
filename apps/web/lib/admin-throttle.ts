import { RateLimiter } from "./rate-limit";

/**
 * Failed /admin logins per client IP: 10 per 15 minutes, then 429 until the window passes.
 * In memory, like the other limits (one instance). Logs never include the IP.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

const g = globalThis as unknown as { __a11ymendAdminFailures?: RateLimiter };
g.__a11ymendAdminFailures ??= new RateLimiter(MAX_FAILURES, WINDOW_MS);

export function adminLockedOut(ip: string, limiter: RateLimiter = g.__a11ymendAdminFailures as RateLimiter) {
  return limiter.peek(ip);
}

export function recordAdminFailure(ip: string, limiter: RateLimiter = g.__a11ymendAdminFailures as RateLimiter) {
  limiter.take(ip);
  const left = limiter.peek(ip).remaining;
  console.warn(`[admin] failed login (${left} attempts left for this client in the window)`);
}
