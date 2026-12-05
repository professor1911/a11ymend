import { type NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "./lib/admin-auth";

/** Next.js request proxy (formerly middleware): HTTP Basic Auth in front of /admin. */
export function proxy(request: NextRequest) {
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
  return new NextResponse(result.body, {
    status: result.status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...result.headers },
  });
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
