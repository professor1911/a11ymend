import { describe, expect, it } from "vitest";
import { checkTarget, isBlockedIp, parseTargetUrl, resolveSafeAddress, TargetError } from "../lib/ip-policy";

const codeOf = async (p: Promise<unknown> | (() => unknown)) => {
  try {
    await (typeof p === "function" ? p() : p);
    return "ok";
  } catch (err) {
    return err instanceof TargetError ? err.code : `unexpected: ${String(err)}`;
  }
};

describe("isBlockedIp", () => {
  it.each([
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.1",
    "172.16.5.4",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.100.100.200", // alibaba metadata (CGNAT range)
    "192.0.0.192", // oracle metadata
    "0.0.0.0",
    "255.255.255.255",
    "224.0.0.1",
    "198.18.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd00:ec2::254", // aws metadata ipv6
    "fc00::1",
    "::ffff:127.0.0.1", // ipv4-mapped loopback
    "::ffff:10.0.0.1",
    "::ffff:7f00:1", // same, hex form
    "64:ff9b::a00:1", // nat64 of 10.0.0.1
    "64:ff9b::7f00:1", // nat64 of 127.0.0.1
    "64:ff9b::a9fe:a9fe", // nat64 of 169.254.169.254
    "64:ff9b:1::a00:1", // local-use nat64 prefix
    "2002:7f00:1::", // 6to4 of 127.0.0.1
    "ff02::1",
    "not-an-ip",
    "",
  ])("blocks %s", (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });

  it.each([
    "93.184.215.14",
    "8.8.8.8",
    "1.1.1.1",
    "2606:4700:4700::1111",
    "2a00:1450:4001:80b::200e",
    "64:ff9b::ac42:93f3", // DNS64 answer for a public site (172.66.147.243)
  ])("allows public %s", (ip) => {
    expect(isBlockedIp(ip)).toBe(false);
  });
});

describe("parseTargetUrl", () => {
  it("adds https:// and drops the fragment", () => {
    expect(parseTargetUrl("example.com/a?b=1#top").href).toBe("https://example.com/a?b=1");
  });

  it.each([
    ["", "invalid_url"],
    ["file:///etc/passwd", "invalid_url"],
    ["ftp://example.com/", "invalid_url"],
    ["javascript:alert(1)", "invalid_url"],
    ["data:text/html,hi", "invalid_url"],
    ["http://user:pw@example.com/", "invalid_url"],
    ["https://example.com:8443/", "blocked_target"],
    ["http://example.com:22/", "blocked_target"],
    ["http://localhost/", "blocked_target"],
    ["http://app.localhost/", "blocked_target"],
    ["http://127.0.0.1/", "blocked_target"],
    ["http://0x7f.1/", "blocked_target"], // hex IPv4
    ["http://2130706433/", "blocked_target"], // decimal IPv4
    ["http://0177.0.0.1/", "blocked_target"], // octal IPv4
    ["http://[::1]/", "blocked_target"],
    ["http://[::ffff:127.0.0.1]/", "blocked_target"],
    ["http://169.254.169.254/latest/meta-data/", "blocked_target"],
    [`https://example.com/${"a".repeat(2100)}`, "invalid_url"],
  ])("%s -> %s", async (input, code) => {
    expect(await codeOf(() => parseTargetUrl(input))).toBe(code);
  });

  it("allows explicit standard ports", () => {
    expect(parseTargetUrl("https://example.com:443/").href).toBe("https://example.com/");
    expect(parseTargetUrl("http://example.com:80/").href).toBe("http://example.com/");
  });
});

describe("resolveSafeAddress / checkTarget (DNS)", () => {
  const dns =
    (table: Record<string, string[]>) =>
    async (host: string): Promise<string[]> => {
      const r = table[host];
      if (!r) throw new Error("ENOTFOUND");
      return r;
    };
  const resolver = dns({
    "public.test": ["93.184.215.14"],
    "internal.test": ["10.1.2.3"],
    "rebind.test": ["93.184.215.14", "127.0.0.1"], // one bad answer is enough to block
    "v6only.test": ["::1"],
    "metadata.test": ["169.254.169.254"],
    "empty.test": [],
  });

  it("returns the address for public names", async () => {
    expect(await resolveSafeAddress("public.test", resolver)).toBe("93.184.215.14");
    expect((await checkTarget("https://public.test/x", resolver)).href).toBe("https://public.test/x");
  });

  it.each([
    ["internal.test", "blocked_target"],
    ["rebind.test", "blocked_target"],
    ["v6only.test", "blocked_target"],
    ["metadata.test", "blocked_target"],
    ["empty.test", "dns_failed"],
    ["missing.test", "dns_failed"],
  ])("%s -> %s", async (host, code) => {
    expect(await codeOf(checkTarget(`https://${host}/`, resolver))).toBe(code);
  });

  it("checks IP literals without DNS", async () => {
    const noDns = async () => {
      throw new Error("should not resolve");
    };
    expect(await resolveSafeAddress("93.184.215.14", noDns)).toBe("93.184.215.14");
    expect(await codeOf(resolveSafeAddress("[::1]", noDns))).toBe("blocked_target");
  });
});
