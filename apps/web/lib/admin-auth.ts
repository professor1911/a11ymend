import { createHash, timingSafeEqual } from "node:crypto";

export type AdminAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 403 | 404; body: string; headers?: Record<string, string> };

/**
 * HTTP Basic Auth for /admin. Any user name; the password must equal ADMIN_PASSWORD.
 * - No ADMIN_PASSWORD set: admin is disabled (404).
 * - Production requires HTTPS (x-forwarded-proto from Fly / Cloud Run), unless allowHttp.
 */
export function checkAdminAuth(input: {
  authorization: string | null;
  forwardedProto: string | null;
  password: string;
  production: boolean;
  allowHttp: boolean;
}): AdminAuthResult {
  if (!input.password) return { ok: false, status: 404, body: "not found" };
  if (input.production && !input.allowHttp && input.forwardedProto?.split(",")[0]?.trim() !== "https") {
    return { ok: false, status: 403, body: "admin requires https" };
  }
  const challenge = {
    ok: false as const,
    status: 401 as const,
    body: "authentication required",
    headers: { "WWW-Authenticate": 'Basic realm="a11ymend admin", charset="UTF-8"' },
  };
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(input.authorization ?? "");
  if (!m) return challenge;
  const decoded = Buffer.from(m[1] as string, "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon < 0) return challenge;
  const given = decoded.slice(colon + 1);
  // Compare fixed-length digests so timing does not reveal length or content.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(input.password).digest();
  return timingSafeEqual(a, b) ? { ok: true } : challenge;
}
