/**
 * Sliding-window rate limiter, kept in memory (one app instance).
 * Each key (client IP) may do `limit` actions per `windowMs`.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** When not allowed: ms until the oldest action leaves the window. */
  retryAfterMs: number;
}

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private calls = 0;
  readonly limit: number;
  readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error("limit must be a positive integer");
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Record an action for `key` if it is within the limit. */
  take(key: string): RateLimitResult {
    const t = this.now();
    if (++this.calls % 1000 === 0) this.sweep(t);
    const recent = this.recent(key, t);
    if (recent.length >= this.limit) {
      return { allowed: false, remaining: 0, retryAfterMs: Math.max(0, (recent[0] as number) + this.windowMs - t) };
    }
    recent.push(t);
    this.hits.set(key, recent);
    return { allowed: true, remaining: this.limit - recent.length, retryAfterMs: 0 };
  }

  /** Look without recording. */
  peek(key: string): RateLimitResult {
    const t = this.now();
    const recent = this.recent(key, t);
    const allowed = recent.length < this.limit;
    return {
      allowed,
      remaining: Math.max(0, this.limit - recent.length),
      retryAfterMs: allowed ? 0 : Math.max(0, (recent[0] as number) + this.windowMs - t),
    };
  }

  /** Number of keys currently tracked (for tests and admin). */
  get size(): number {
    return this.hits.size;
  }

  private recent(key: string, t: number): number[] {
    const list = (this.hits.get(key) ?? []).filter((ts) => ts > t - this.windowMs);
    if (list.length === 0) this.hits.delete(key);
    return list;
  }

  private sweep(t: number): void {
    for (const key of [...this.hits.keys()]) this.recent(key, t);
  }
}
