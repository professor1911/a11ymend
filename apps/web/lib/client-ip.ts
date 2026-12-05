import { isIP } from "node:net";
import { config } from "./config";

type HeaderSource = { get(name: string): string | null };

/**
 * The client IP, from the header your host sets. Used only as a rate-limit key; never stored.
 * - Fly.io sets Fly-Client-IP.
 * - Cloud Run appends the client IP to X-Forwarded-For (anything before it can be spoofed),
 *   so with N trusted hops we take the N-th entry from the end.
 */
export function clientIp(
  headers: HeaderSource,
  opts: { header: string; hops: number } = { header: config.clientIpHeader, hops: config.trustedProxyHops },
): string {
  if (opts.header === "none") return "local";
  const raw = headers.get(opts.header);
  if (!raw) return "unknown";
  let candidate = raw.trim();
  if (opts.header === "x-forwarded-for") {
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    candidate = parts[parts.length - Math.max(1, opts.hops)] ?? parts[0] ?? "";
  }
  return isIP(candidate) ? candidate : "unknown";
}
