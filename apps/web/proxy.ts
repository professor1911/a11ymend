import { type NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "./lib/admin-auth";
import { adminLockedOut, recordAdminFailure } from "./lib/admin-throttle";
import { clientIp } from "./lib/client-ip";

/** Next.js request proxy (formerly middleware): HTTP Basic Auth in front of /admin. */
export function proxy(request: NextRequest) {
  const ip = clientIp(request.headers);
  const lock = adminLockedOut(ip);
  if (!lock.allowed) {
    return new NextResponse("too many failed logins, try again later", {
      status: 429,
      headers: { "Retry-After": String(Math.ceil(lock.retryAfterMs / 1000)), "Cache-Control": "no-store" },
    });
  }
  const result = checkAdminAuth({
    authorization: request.headers.get("authorization"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
    password: process.env.ADMIN_PASSWORD ?? "",
    production: process.env.NODE_ENV === "production",
    allowHttp: process.env.ADMIN_ALLOW_HTTP === "1",
  });
  if (result.ok) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
  // A 401 that answers a sent password is a failed attempt; the first challenge is not.
  if (result.status === 401 && request.headers.get("authorization")) recordAdminFailure(ip);
  return new NextResponse(result.body, {
    status: result.status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...result.headers },
  });
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
