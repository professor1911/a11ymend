import { clientIp } from "../../../../../lib/client-ip";
import { BodyError, readJson } from "../../../../../lib/read-json";
import { addFeedback, FeedbackError } from "../../../../../lib/service";

export const dynamic = "force-dynamic";

/** POST {"fingerprint": "…", "ruleId": "…", "comment": "optional"} -> 201 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let body: Record<string, unknown> | null;
  try {
    body = (await readJson(request)) as Record<string, unknown> | null;
  } catch (err) {
    if (err instanceof BodyError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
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
