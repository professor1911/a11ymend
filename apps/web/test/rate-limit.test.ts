import { describe, expect, it } from "vitest";
import { RateLimiter } from "../lib/rate-limit";

const HOUR = 3_600_000;

describe("RateLimiter", () => {
  const setup = () => {
    let t = 1_000_000;
    const limiter = new RateLimiter(5, HOUR, () => t);
    return { limiter, advance: (ms: number) => (t += ms) };
  };

  it("allows 5 per hour per key, then blocks with a retry time", () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) {
      expect(limiter.take("1.2.3.4")).toMatchObject({ allowed: true, remaining: 4 - i });
      advance(60_000);
    }
    const blocked = limiter.take("1.2.3.4");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(HOUR - 5 * 60_000); // until the first hit leaves the window
  });

  it("keeps keys separate", () => {
    const { limiter } = setup();
    for (let i = 0; i < 5; i++) limiter.take("a");
    expect(limiter.take("a").allowed).toBe(false);
    expect(limiter.take("b").allowed).toBe(true);
  });

  it("slides: one slot frees up when the oldest hit is an hour old", () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) {
      limiter.take("a");
      advance(10 * 60_000);
    }
    expect(limiter.take("a").allowed).toBe(false); // t = +50 min
    advance(10 * 60_000 + 1); // first hit (t=0) is now outside the window
    expect(limiter.take("a").allowed).toBe(true);
    expect(limiter.take("a").allowed).toBe(false);
  });

  it("blocked attempts do not extend the wait", () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) limiter.take("a");
    for (let i = 0; i < 20; i++) limiter.take("a");
    advance(HOUR + 1);
    expect(limiter.take("a").allowed).toBe(true);
  });

  it("peek does not record", () => {
    const { limiter } = setup();
    for (let i = 0; i < 10; i++) expect(limiter.peek("a").allowed).toBe(true);
    expect(limiter.take("a").remaining).toBe(4);
  });

  it("forgets keys once their window has passed", () => {
    const { limiter, advance } = setup();
    limiter.take("a");
    limiter.take("b");
    advance(HOUR + 1);
    limiter.peek("a");
    limiter.peek("b");
    expect(limiter.size).toBe(0);
  });

  it("rejects a bad limit", () => {
    expect(() => new RateLimiter(0, HOUR)).toThrow();
  });
});
