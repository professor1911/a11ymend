import { clientIp } from "../../lib/client-ip";
import { SubmitError, submitScan } from "../../lib/service";

export const dynamic = "force-dynamic";

const MAX_FORM_BYTES = 8 * 1024;

/** 303 so the browser follows with a GET (no "resend form?" on reload). */
function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}

function backToForm(code: string, url: string, retryMinutes?: number): Response {
  const q = new URLSearchParams({ error: code });
  if (url) q.set("url", url.slice(0, 2048));
  if (retryMinutes) q.set("retry", String(retryMinutes));
  return seeOther(`/?${q.toString()}#scan`);
}

/**
 * The home page form posts here as a plain HTML form, so scanning works without JavaScript.
 * Success: 303 to /scans/:id. Errors: 303 back to / with an error code the page turns into a message.
 */
export async function POST(request: Request) {
  // Plain forms can be posted from any site; only accept our own.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    return new Response("cross-site form posts are not allowed", { status: 403 });
  }
  if (Number(request.headers.get("content-length") ?? "0") > MAX_FORM_BYTES) {
    return backToForm("invalid_url", "");
  }

  let url = "";
  try {
    url = String((await request.formData()).get("url") ?? "");
  } catch {
    return backToForm("invalid_url", "");
  }

  try {
    const { id } = await submitScan(url, clientIp(request.headers));
    return seeOther(`/scans/${id}`);
  } catch (err) {
    if (err instanceof SubmitError) {
      return backToForm(
        err.code,
        url,
        err.retryAfterMs ? Math.max(1, Math.ceil(err.retryAfterMs / 60_000)) : undefined,
      );
    }
    console.error("[POST /scan]", err);
    return backToForm("internal", url);
  }
}
