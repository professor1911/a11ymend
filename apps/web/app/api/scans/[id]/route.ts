import { getScanView } from "../../../../lib/service";

export const dynamic = "force-dynamic";

/** GET -> {id, url, status, queuePosition, durationMs, result, error}. Never includes stack traces. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const view = getScanView((await params).id);
  if (!view) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    {
      id: view.id,
      url: view.url,
      status: view.status,
      queuePosition: view.position,
      createdAt: new Date(view.createdAt).toISOString(),
      durationMs: view.durationMs,
      result: view.result,
      error: view.status === "failed" ? { code: view.errorCode, message: view.publicError } : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
