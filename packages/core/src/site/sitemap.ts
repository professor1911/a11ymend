import { type FetchTextOptions, fetchText } from "./fetch";

export interface ParsedSitemap {
  kind: "urlset" | "index";
  locs: string[];
}

const LOC = /<(?:[\w-]+:)?loc>\s*(?:<!\[CDATA\[)?\s*([\s\S]*?)\s*(?:\]\]>)?\s*<\/(?:[\w-]+:)?loc>/gi;

function decodeXml(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_, e: string) => {
    const lower = e.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    const code = lower.startsWith("#x") ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/**
 * Read the <loc> entries of a sitemap or sitemap index. A plain text scan, not an XML parser:
 * no entities beyond the five built-in ones and numeric references, so no XXE.
 */
export function parseSitemap(xml: string): ParsedSitemap {
  const kind = /<(?:[\w-]+:)?sitemapindex[\s>]/i.test(xml) ? "index" : "urlset";
  const locs = [...xml.matchAll(LOC)].map((m) => decodeXml(m[1] ?? "").trim()).filter(Boolean);
  return { kind, locs };
}

export interface SitemapReadOptions {
  fetch: FetchTextOptions;
  /** Stop once this many pages are accepted. */
  limit: number;
  /** Return true to keep a page URL. */
  accept: (url: URL) => boolean;
}

/** Sitemap index files nested deeper than this are not read. */
const MAX_INDEX_DEPTH = 2;
const MAX_FILES = 50;

/**
 * Collect page URLs from a sitemap, following sitemap index files. Only pages on the sitemap's
 * own origin are kept (as the sitemap protocol requires). Throws if the first file can't be read.
 */
export async function readSitemap(start: URL, options: SitemapReadOptions): Promise<{ urls: URL[]; notes: string[] }> {
  const urls: URL[] = [];
  const notes: string[] = [];
  const queue: { url: URL; depth: number }[] = [{ url: start, depth: 0 }];
  const seen = new Set<string>();
  let files = 0;
  let offOrigin = 0;

  while (queue.length && urls.length < options.limit) {
    const item = queue.shift() as { url: URL; depth: number };
    if (seen.has(item.url.href)) continue;
    seen.add(item.url.href);
    if (++files > MAX_FILES) {
      notes.push(`Stopped reading sitemaps after ${MAX_FILES} files.`);
      break;
    }
    let text: string;
    try {
      const res = await fetchText(item.url, options.fetch);
      if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
      text = res.text;
    } catch (err) {
      const msg = `Could not read sitemap ${item.url.href}: ${err instanceof Error ? err.message : String(err)}`;
      if (item.url === start) throw new Error(msg);
      notes.push(msg);
      continue;
    }
    const parsed = parseSitemap(text);
    for (const loc of parsed.locs) {
      let url: URL;
      try {
        url = new URL(loc, item.url);
      } catch {
        continue;
      }
      if (parsed.kind === "index") {
        if (item.depth + 1 <= MAX_INDEX_DEPTH) queue.push({ url, depth: item.depth + 1 });
        continue;
      }
      if (url.origin !== start.origin) {
        offOrigin++;
        continue;
      }
      if (options.accept(url)) urls.push(url);
      if (urls.length >= options.limit) break;
    }
  }
  if (offOrigin) notes.push(`Left out ${offOrigin} sitemap URL(s) on another origin than ${start.origin}.`);
  return { urls, notes };
}
