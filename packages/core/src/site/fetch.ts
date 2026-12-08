import { gunzipSync } from "node:zlib";

export interface FetchTextOptions {
  userAgent: string;
  /** Sent only to URLs whose origin is in `headerOrigins`, on every redirect hop too. */
  headers?: Record<string, string> | undefined;
  headerOrigins: ReadonlySet<string>;
  timeoutMs: number;
  /** Largest body accepted, after gzip decompression. */
  maxBytes: number;
  signal?: AbortSignal | undefined;
}

export interface FetchedText {
  status: number;
  /** URL after redirects. */
  url: URL;
  text: string;
}

const MAX_REDIRECTS = 5;

/**
 * GET a text file (robots.txt, sitemap) with a size limit and a timeout. Redirects are followed
 * here, one hop at a time, so extra headers never reach another origin. `.gz` bodies are unpacked.
 */
export async function fetchText(start: URL, options: FetchTextOptions): Promise<FetchedText> {
  const timeout = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? anySignal([options.signal, timeout]) : timeout;
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const headers: Record<string, string> = {
      ...(options.headerOrigins.has(url.origin) ? options.headers : {}),
      "User-Agent": options.userAgent,
    };
    const res = await fetch(url, { headers, redirect: "manual", signal });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {});
      url = new URL(location, url);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`Redirected to ${url.protocol}`);
      continue;
    }
    const bytes = await readLimited(res, options.maxBytes);
    const body =
      bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: options.maxBytes }) : bytes;
    return { status: res.status, url, text: new TextDecoder().decode(body) };
  }
  throw new Error(`Too many redirects from ${start.href}`);
}

async function readLimited(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      await res.body.cancel().catch(() => {});
      throw new Error(`File is larger than ${Math.round(maxBytes / 1024)} KB`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** AbortSignal.any() is Node 20.3+; this works on every Node 20. */
function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}
