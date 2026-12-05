import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

/**
 * SSRF policy: which URLs and IP addresses the scanner may reach.
 * Used twice: once up front on the submitted URL (for a clear error message),
 * and again in the egress proxy for every connection Chromium makes.
 */

/** Ports the scanner may connect to. */
export const ALLOWED_PORTS: ReadonlySet<number> = new Set([80, 443]);

/** Ranges not covered by ipaddr.js range() names, or worth listing explicitly. */
const EXTRA_BLOCKED_CIDRS = [
  "0.0.0.0/8", // "this network"
  "100.64.0.0/10", // carrier-grade NAT (also Alibaba metadata 100.100.100.200)
  "169.254.0.0/16", // link-local, incl. cloud metadata 169.254.169.254
  "192.0.0.0/24", // IETF protocol assignments (incl. Oracle metadata 192.0.0.192)
  "192.0.2.0/24", // TEST-NET-1
  "198.18.0.0/15", // benchmarking
  "198.51.100.0/24", // TEST-NET-2
  "203.0.113.0/24", // TEST-NET-3
  "240.0.0.0/4", // reserved
  "64:ff9b:1::/48", // local-use NAT64
  "2002::/16", // 6to4: embeds IPv4
  "2001::/32", // Teredo: embeds IPv4
  "fc00::/7", // unique local (incl. AWS metadata fd00:ec2::254)
  "fe80::/10", // link-local
].map((c) => ipaddr.parseCIDR(c));

const NAT64_WELL_KNOWN = ipaddr.parseCIDR("64:ff9b::/96");

/** True if the scanner must not connect to this IP address. Invalid input counts as blocked. */
export function isBlockedIp(ip: string): boolean {
  const raw = ip.replace(/^\[|\]$/g, "");
  if (!ipaddr.isValid(raw)) return true;
  let addr = ipaddr.parse(raw);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
    addr = (addr as ipaddr.IPv6).toIPv4Address();
  }
  // DNS64/NAT64 networks return 64:ff9b::<ipv4>. Judge the embedded IPv4 address instead,
  // so public sites work on IPv6-only networks while 64:ff9b::10.0.0.1 stays blocked.
  if (addr.kind() === "ipv6" && addr.match(NAT64_WELL_KNOWN)) {
    const bytes = addr.toByteArray().slice(12);
    return isBlockedIp(bytes.join("."));
  }
  // Anything that is not plain public unicast: private, loopback, link-local, multicast, reserved, …
  if (addr.range() !== "unicast") return true;
  return EXTRA_BLOCKED_CIDRS.some(([net, bits]) => net.kind() === addr.kind() && addr.match(net, bits));
}

export type TargetErrorCode = "invalid_url" | "blocked_target" | "dns_failed";

export class TargetError extends Error {
  readonly code: TargetErrorCode;
  constructor(code: TargetErrorCode, message: string) {
    super(message);
    this.name = "TargetError";
    this.code = code;
  }
}

/**
 * Parse and check a user-supplied URL without network access.
 * Adds https:// when no scheme is given. Throws TargetError.
 */
export function parseTargetUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new TargetError("invalid_url", "enter a url, e.g. https://example.com");
  if (trimmed.length > 2048) throw new TargetError("invalid_url", "url is too long (max 2048 characters)");
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new TargetError("invalid_url", "not a valid url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TargetError("invalid_url", "only http:// and https:// urls can be scanned");
  }
  if (url.username || url.password) {
    throw new TargetError("invalid_url", "urls with a username or password are not allowed");
  }
  if (url.port && !ALLOWED_PORTS.has(Number(url.port))) {
    throw new TargetError("blocked_target", "only the standard ports 80 and 443 are allowed");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) throw new TargetError("invalid_url", "the url has no host name");
  if (host === "localhost" || host.endsWith(".localhost")) {
    throw new TargetError("blocked_target", "local addresses can't be scanned");
  }
  // IP literals can be checked right away. WHATWG URL parsing has already turned
  // forms like 0x7f.1 or 2130706433 into dotted decimal.
  if (ipaddr.isValid(host) && isBlockedIp(host)) {
    throw new TargetError("blocked_target", "private, local and reserved addresses can't be scanned");
  }
  url.hash = "";
  return url;
}

/** Resolves a host name to all of its IP addresses. Replaceable in tests. */
export type Resolver = (host: string) => Promise<string[]>;

export const systemResolver: Resolver = async (host) => {
  const records = await lookup(host, { all: true, verbatim: true });
  return records.map((r) => r.address);
};

/**
 * Resolve a host and return an address that is safe to connect to.
 * Every address the name resolves to must be allowed, so a name that mixes
 * public and private answers is rejected. Throws TargetError.
 */
export async function resolveSafeAddress(host: string, resolve: Resolver = systemResolver): Promise<string> {
  const bare = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (bare === "localhost" || bare.endsWith(".localhost")) {
    throw new TargetError("blocked_target", "local addresses can't be scanned");
  }
  let addresses: string[];
  if (ipaddr.isValid(bare)) {
    addresses = [bare];
  } else {
    try {
      addresses = await resolve(bare);
    } catch {
      throw new TargetError("dns_failed", `could not resolve ${bare}`);
    }
  }
  if (addresses.length === 0) throw new TargetError("dns_failed", `could not resolve ${bare}`);
  if (addresses.some(isBlockedIp)) {
    throw new TargetError("blocked_target", `${bare} points to a private, local or reserved address`);
  }
  return addresses[0] as string;
}

/** Full up-front check for a submitted URL: syntax, scheme, port and DNS. Throws TargetError. */
export async function checkTarget(input: string, resolve: Resolver = systemResolver): Promise<URL> {
  const url = parseTargetUrl(input);
  await resolveSafeAddress(url.hostname, resolve);
  return url;
}
