/** Query parameters that only track clicks; removed before URLs are compared. */
const TRACKING_PARAM = /^(utm_[a-z0-9_]+|gclid|dclid|gbraid|wbraid|fbclid|msclkid|yclid|mc_cid|mc_eid|_hsenc|_hsmkt)$/i;

/** File types that are never HTML pages. */
const NON_HTML_EXTENSION =
  /\.(pdf|zip|gz|tgz|tar|rar|7z|bz2|xz|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|heic|mp3|mp4|m4a|m4v|wav|ogg|oga|webm|mov|avi|mkv|flac|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|json|xml|txt|rss|atom|ics|css|js|mjs|map|woff2?|ttf|otf|eot|exe|msi|dmg|pkg|deb|rpm|apk|iso|epub)$/i;

/**
 * Links a crawler must not follow: they sign people in or out, or change data (carts, deletes,
 * unsubscribes). Matched on the path and query, as whole words between /, -, _, ., ?, & and =.
 */
const UNSAFE_LINK =
  /(^|[/_.?&=-])(log-?in|log-?out|log-?off|sign-?in|sign-?out|sign-?up|signin|signout|register|auth|add-to-cart|add_to_cart|addtocart|checkout|delete|remove|unsubscribe)($|[/_.?&=-])|cart\/add|wp-login\.php|wp-admin/i;

/** A copy of `url` without its fragment and tracking parameters, with the query sorted. */
export function cleanUrl(url: URL): URL {
  const out = new URL(url.href);
  out.hash = "";
  for (const name of [...out.searchParams.keys()]) {
    if (TRACKING_PARAM.test(name)) out.searchParams.delete(name);
  }
  out.searchParams.sort();
  if (![...out.searchParams.keys()].length) out.search = "";
  return out;
}

/**
 * The key used to decide whether two URLs are the same page: origin + path, plus the query
 * when `keepQuery` is on. Expects a cleanUrl() result.
 */
export function pageIdentity(url: URL, keepQuery: boolean): string {
  return url.origin + url.pathname + (keepQuery ? url.search : "");
}

/** Why a discovered link should not be visited, or undefined if it can be. */
export function linkSkipReason(url: URL): string | undefined {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "not a web page";
  if (NON_HTML_EXTENSION.test(url.pathname)) return "not an HTML page";
  let text = url.pathname + url.search;
  try {
    text = decodeURIComponent(text);
  } catch {
    // keep the encoded form
  }
  if (UNSAFE_LINK.test(text)) return "looks like a sign-in, sign-out or data-changing link";
  return undefined;
}

/**
 * Parse a URL list: one URL per line. Blank lines and comments (a `#` at the start of a line,
 * or after a space) are ignored. A `#` inside a URL is kept.
 */
export function parseUrlList(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (line) out.push(line);
  }
  return out;
}
