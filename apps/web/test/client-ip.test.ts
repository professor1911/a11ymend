import { describe, expect, it } from "vitest";
import { clientIp } from "../lib/client-ip";

const h = (o: Record<string, string>) => new Headers(o);

describe("clientIp", () => {
  it("reads Fly-Client-IP", () => {
    expect(clientIp(h({ "fly-client-ip": "203.0.113.7" }), { header: "fly-client-ip", hops: 1 })).toBe("203.0.113.7");
  });
  it("takes the entry appended by the trusted proxy, ignoring spoofed ones in front", () => {
    const headers = h({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" });
    expect(clientIp(headers, { header: "x-forwarded-for", hops: 1 })).toBe("203.0.113.9");
    expect(clientIp(headers, { header: "x-forwarded-for", hops: 2 })).toBe("1.1.1.1");
  });
  it("falls back to a shared key for missing or invalid values", () => {
    expect(clientIp(h({}), { header: "fly-client-ip", hops: 1 })).toBe("unknown");
    expect(clientIp(h({ "fly-client-ip": "evil" }), { header: "fly-client-ip", hops: 1 })).toBe("unknown");
    expect(clientIp(h({}), { header: "none", hops: 1 })).toBe("local");
  });
});
