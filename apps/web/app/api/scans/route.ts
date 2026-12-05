import { clientIp } from "../../../lib/client-ip";
import { SubmitError, submitScan } from "../../../lib/service";

export const dynamic = "force-dynamic";

/** POST {"url": "https://example.com"} -> 202 {id, status, queuePosition} */
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ error: "invalid_request", message: 'send json: {"url": "…"}' }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_request", message: "body is not valid json" }, { status: 400 });
  }
  const url = typeof (body as { url?: unknown })?.url === "string" ? (body as { url: string }).url : "";
  try {
    const { id, position } = await submitScan(url, clientIp(request.headers));
    return Response.json(
      { id, status: position === 0 ? "running" : "queued", queuePosition: position || null },
      { status: 202, headers: { Location: `/api/scans/${id}` } },
    );
  } catch (err) {
    if (err instanceof SubmitError) {
      const headers: Record<string, string> = {};
      if (err.retryAfterMs) headers["Retry-After"] = String(Math.ceil(err.retryAfterMs / 1000));
      return Response.json({ error: err.code, message: err.message }, { status: err.status, headers });
    }
    console.error("[POST /api/scans]", err);
    return Response.json({ error: "internal", message: "something went wrong" }, { status: 500 });
  }
}
