import { createServer, request, type Server } from "node:http";
import { type AddressInfo, connect } from "node:net";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchProxiedBrowser } from "../lib/browser";
import { BLOCKED_STATUS_TEXT, type EgressProxy, splitHostPort, startEgressProxy } from "../lib/egress-proxy";
import { resolveSafeAddress } from "../lib/ip-policy";

/**
 * A local "upstream" server stands in for the internet. The proxy treats the name
 * "public.test" as a public site that happens to live on 127.0.0.1; every other
 * name or IP goes through the real policy, so 127.0.0.1 / localhost must be blocked.
 */
let upstream: Server;
let port = 0;
let proxy: EgressProxy;
const secretHits: string[] = [];

const page = (p: number) => `<!doctype html><html lang="en"><head><title>t</title></head><body><main>
<h1>probe</h1>
<img alt="" src="http://169.254.169.254/latest/meta-data/">
<script>
  for (const u of ["http://localhost:${p}/secret?via=localhost", "http://127.0.0.1:${p}/secret?via=ip",
                   "http://[::1]:${p}/secret?via=v6"]) fetch(u, { mode: "no-cors" }).catch(() => {});
</script></main></body></html>`;

beforeAll(async () => {
  upstream = createServer((req, res) => {
    if (req.url?.startsWith("/secret")) {
      secretHits.push(req.url);
      res.end("secret");
    } else if (req.url === "/redirect") {
      res.writeHead(302, { location: `http://127.0.0.1:${port}/secret?via=redirect` }).end();
    } else {
      res.writeHead(200, { "content-type": "text/html" }).end(page(port));
    }
  });
  await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", r));
  port = (upstream.address() as AddressInfo).port;
  proxy = await startEgressProxy({
    allowedPorts: new Set([port]),
    resolveSafe: (host, resolve) =>
      host === "public.test" ? Promise.resolve("127.0.0.1") : resolveSafeAddress(host, resolve),
  });
});

afterAll(async () => {
  await proxy?.close();
  upstream?.closeAllConnections();
  await new Promise((r) => upstream?.close(r));
});

function viaProxy(url: string): Promise<{ status: number; statusText: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port: proxy.port, path: url, headers: { host: new URL(url).host } },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, statusText: res.statusMessage ?? "", body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function connectVia(authority: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(proxy.port, "127.0.0.1", () =>
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`),
    );
    socket.once("data", (d) => {
      resolve(d.toString().split("\r\n")[0] ?? "");
      socket.destroy();
    });
    socket.on("error", reject);
  });
}

describe("splitHostPort", () => {
  it("parses names, IPv4 and IPv6", () => {
    expect(splitHostPort("example.com:443")).toEqual({ host: "example.com", port: 443 });
    expect(splitHostPort("[::1]:443")).toEqual({ host: "::1", port: 443 });
    expect(splitHostPort("::1:443")).toBeNull();
    expect(splitHostPort("example.com")).toBeNull();
  });
});

describe("egress proxy (plain http)", () => {
  it("forwards requests to allowed hosts", async () => {
    const r = await viaProxy(`http://public.test:${port}/`);
    expect(r.status).toBe(200);
    expect(r.body).toContain("probe");
  });
  it.each(["127.0.0.1", "localhost", "[::1]", "169.254.169.254", "10.0.0.1"])("blocks %s", async (host) => {
    const r = await viaProxy(`http://${host}:${port}/secret`);
    expect(r.status).toBe(403);
    expect(r.statusText).toBe(BLOCKED_STATUS_TEXT);
  });
  it("blocks ports outside the allow list", async () => {
    expect((await viaProxy("http://public.test:22/")).status).toBe(403);
  });
});

describe("egress proxy (CONNECT tunnels for https/wss)", () => {
  it("opens tunnels to allowed hosts", async () => {
    expect(await connectVia(`public.test:${port}`)).toBe("HTTP/1.1 200 Connection Established");
  });
  it.each(["127.0.0.1", "localhost", "[::1]", "169.254.169.254"])("refuses %s", async (host) => {
    expect(await connectVia(`${host}:${port}`)).toBe(`HTTP/1.1 403 ${BLOCKED_STATUS_TEXT}`);
  });
  it("refuses malformed targets", async () => {
    expect(await connectVia("no-port")).toBe("HTTP/1.1 400 Bad Request");
  });
});

describe("chromium behind the egress proxy", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchProxiedBrowser(proxy.url);
  });
  afterAll(async () => {
    await browser?.close();
  });

  it("loads public pages but the page cannot reach localhost, loopback or metadata IPs", async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    const res = await p.goto(`http://public.test:${port}/`);
    expect(res?.status()).toBe(200);
    await p.waitForTimeout(1500); // let the page's fetch() calls and image load run
    await ctx.close();
    expect(secretHits).toEqual([]);
  });

  it("blocks a redirect to a private address", async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    const res = await p.goto(`http://public.test:${port}/redirect`);
    expect(res?.status()).toBe(403);
    expect(res?.statusText()).toBe(BLOCKED_STATUS_TEXT);
    await ctx.close();
    expect(secretHits).toEqual([]);
  });

  it("cannot open localhost directly either", async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    const res = await p.goto(`http://localhost:${port}/secret`).catch(() => null);
    expect(res?.status() ?? 403).toBe(403);
    await ctx.close();
    expect(secretHits).toEqual([]);
  });
});
