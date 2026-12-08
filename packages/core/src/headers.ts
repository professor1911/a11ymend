import type { BrowserContext, Route } from "playwright";

const MAX_REDIRECTS = 10;

/** What the header router learned about the last navigation. */
export interface HeaderRouting {
  /**
   * If the last navigation was redirected to another URL on an allowed origin, that URL.
   * The caller should navigate there next. Reading it clears it.
   */
  takeRedirect(): string | undefined;
}

const originOf = (url: string): string | undefined => {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

/**
 * Send `headers` only to requests whose origin is in `origins`.
 *
 * Playwright's `extraHTTPHeaders` goes to every request (third-party scripts, images) and
 * `route.continue({ headers })` carries headers across redirects, including cross-origin ones.
 * So allowed requests are fetched here, with redirects not followed:
 * - a redirect to another origin is handed to the browser, which follows it without the headers;
 * - for a page navigation, same-origin redirects are followed here (with the headers). If the chain
 *   ends at a different URL, the browser gets an empty page and takeRedirect() returns that URL,
 *   so the caller navigates there in a fresh, routed request.
 * Playwright does not route redirected requests, so this is the only way to keep the headers on
 * every same-origin hop and off every other one.
 */
export async function routeHeaders(
  context: BrowserContext,
  headers: Record<string, string>,
  origins: ReadonlySet<string>,
): Promise<HeaderRouting> {
  let pendingRedirect: string | undefined;

  const handle = async (route: Route) => {
    const request = route.request();
    const origin = originOf(request.url());
    if (!origin || !origins.has(origin)) return route.continue();

    const navigation = request.isNavigationRequest() && request.frame().parentFrame() === null;
    let url = request.url();
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await route.fetch({
        url,
        headers: { ...request.headers(), ...headers },
        maxRedirects: 0,
      });
      const status = response.status();
      const location = response.headers().location;
      if (status < 300 || status >= 400 || !location) {
        if (url === request.url()) return route.fulfill({ response });
        // The navigation was redirected within the origin: load the final URL as its own navigation.
        pendingRedirect = url;
        return route.fulfill({ status: 200, contentType: "text/html", body: "" });
      }
      const next = new URL(location, url).href;
      if (!navigation || !origins.has(originOf(next) ?? "")) {
        // Leaving the origin (or a sub-resource redirect): the browser follows it without our headers.
        return route.fulfill({ status, headers: { location: next } });
      }
      url = next;
    }
    return route.abort("failed");
  };

  await context.route("**/*", async (route) => {
    try {
      await handle(route);
    } catch {
      // The context may be closing (abort, timeout). Ignore: the navigation itself reports the error.
      await route.abort("failed").catch(() => {});
    }
  });

  return {
    takeRedirect() {
      const url = pendingRedirect;
      pendingRedirect = undefined;
      return url;
    },
  };
}
