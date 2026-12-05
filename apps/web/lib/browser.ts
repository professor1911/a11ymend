import { type Browser, chromium } from "playwright";
import { loadCore } from "./core";
import { type EgressProxy, startEgressProxy } from "./egress-proxy";

/**
 * One shared Chromium for all scans, with every request forced through the egress proxy.
 * Relaunched automatically if it crashes or disconnects.
 */
type BrowserState = { browser?: Browser; launching?: Promise<Browser>; proxy?: Promise<EgressProxy> };
const g = globalThis as unknown as { __a11ymendBrowser?: BrowserState };
g.__a11ymendBrowser ??= {};
const state: BrowserState = g.__a11ymendBrowser;

export const CHROMIUM_ARGS = [
  // Stop WebRTC from sending UDP to local addresses (UDP bypasses the HTTP proxy).
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  // Small /dev/shm in containers.
  "--disable-dev-shm-usage",
];

/** Launch Chromium behind the given proxy. Playwright adds `<-loopback>` so localhost also goes through it. */
export async function launchProxiedBrowser(proxyUrl: string): Promise<Browser> {
  try {
    return await chromium.launch({
      headless: true,
      proxy: { server: proxyUrl, bypass: "<-loopback>" },
      args: CHROMIUM_ARGS,
    });
  } catch (err) {
    // Reuse core's friendly "browser not installed" error.
    if (/Executable doesn't exist/i.test(String(err))) await (await loadCore()).launchBrowser();
    throw err;
  }
}

export async function getBrowser(): Promise<Browser> {
  if (state.browser?.isConnected()) return state.browser;
  state.launching ??= (async () => {
    state.proxy ??= startEgressProxy({
      onBlocked: (host, reason) => console.warn(`[egress] blocked ${host}: ${reason}`),
    });
    const proxy = await state.proxy;
    const browser = await launchProxiedBrowser(proxy.url);
    browser.on("disconnected", () => {
      if (state.browser === browser) state.browser = undefined;
    });
    state.browser = browser;
    return browser;
  })().finally(() => {
    state.launching = undefined;
  });
  return state.launching;
}
