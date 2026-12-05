import { clientIp } from "../../../../../lib/client-ip";
import { addFeedback, FeedbackError } from "../../../../../lib/service";

export const dynamic = "force-dynamic";

/** POST {"fingerprint": "…", "ruleId": "…", "comment": "optional"} -> 201 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ error: "invalid_request" }, { status: 415 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    addFeedback(
      {
        scanId: (await params).id,
        fingerprint: str(body?.fingerprint),
        ruleId: str(body?.ruleId),
        comment: str(body?.comment),
      },
      clientIp(request.headers),
    );
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    if (err instanceof FeedbackError) return Response.json({ error: err.message }, { status: err.status });
    console.error("[POST feedback]", err);
    return Response.json({ error: "internal" }, { status: 500 });
  }
}
