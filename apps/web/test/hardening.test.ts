import { describe, expect, it } from "vitest";
import { adminLockedOut, recordAdminFailure } from "../lib/admin-throttle";
import { RateLimiter } from "../lib/rate-limit";
import { BodyError, readJson } from "../lib/read-json";
import { trustedHelpUrl } from "../lib/safe-url";

const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://x/api", { method: "POST", body, headers });

describe("readJson", () => {
  it("parses small json bodies", async () => {
    expect(await readJson(post('{"url":"https://example.com"}'))).toEqual({ url: "https://example.com" });
  });
  it("rejects bodies over the limit, even without content-length", async () => {
    const big = JSON.stringify({ url: "a".repeat(20_000) });
    await expect(readJson(post(big))).rejects.toMatchObject({ status: 413 });
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(big));
        c.close();
      },
    });
    const chunked = new Request("http://x/api", {
      method: "POST",
      body: stream,
      headers: { "content-type": "application/json" },
      duplex: "half",
    } as RequestInit);
    await expect(readJson(chunked)).rejects.toBeInstanceOf(BodyError);
  });
  it("rejects wrong content type and invalid json", async () => {
    await expect(readJson(post("{}", { "content-type": "text/plain" }))).rejects.toMatchObject({ status: 415 });
    await expect(readJson(post("{nope"))).rejects.toMatchObject({ status: 400 });
  });
});

describe("trustedHelpUrl", () => {
  it("allows axe-core's documentation only", () => {
    expect(trustedHelpUrl("https://dequeuniversity.com/rules/axe/4.14/image-alt")).toContain("dequeuniversity.com");
    expect(trustedHelpUrl("javascript:alert(1)")).toBeNull();
    expect(trustedHelpUrl("https://dequeuniversity.com.evil.example/x")).toBeNull();
    expect(trustedHelpUrl("http://dequeuniversity.com/x")).toBeNull();
    expect(trustedHelpUrl("not a url")).toBeNull();
  });
});

describe("admin throttle", () => {
  it("locks a client out after 10 failures", () => {
    const limiter = new RateLimiter(10, 15 * 60 * 1000);
    for (let i = 0; i < 10; i++) {
      expect(adminLockedOut("1.2.3.4", limiter).allowed).toBe(true);
      recordAdminFailure("1.2.3.4", limiter);
    }
    expect(adminLockedOut("1.2.3.4", limiter).allowed).toBe(false);
    expect(adminLockedOut("5.6.7.8", limiter).allowed).toBe(true);
  });
});

describe("publicErrorMessage", () => {
  it("explains when a site's security policy blocked the checker", async () => {
    const { publicErrorMessage } = await import("../lib/service");
    expect(
      publicErrorMessage("SCAN_FAILED", "The site's security policy blocked the accessibility checker. (https://x/)"),
    ).toBe("the site's security policy blocked the accessibility checker");
    expect(publicErrorMessage("SCAN_FAILED", "something else")).toBe(
      "the accessibility check could not run on this page",
    );
  });
});
