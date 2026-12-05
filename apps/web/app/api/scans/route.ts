import { clientIp } from "../../../lib/client-ip";
import { BodyError, readJson } from "../../../lib/read-json";
import { SubmitError, submitScan } from "../../../lib/service";

export const dynamic = "force-dynamic";

/** POST {"url": "https://example.com"} -> 202 {id, status, queuePosition} */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request);
  } catch (err) {
    if (err instanceof BodyError)
      return Response.json({ error: "invalid_request", message: err.message }, { status: err.status });
    throw err;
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
