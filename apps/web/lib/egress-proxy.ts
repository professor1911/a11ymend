import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo, connect, type Socket } from "node:net";
import { ALLOWED_PORTS, type Resolver, resolveSafeAddress, systemResolver } from "./ip-policy";

/**
 * A small forward proxy that every request from the scanning browser goes through.
 *
 * It resolves DNS itself and connects to the exact IP address it checked, so a page
 * cannot reach private or metadata addresses: not through redirects, sub-resources,
 * fetch/XHR, WebSockets, or DNS rebinding (the browser never resolves names itself).
 */

export interface EgressProxyOptions {
  /** Replaceable for tests. */
  resolve?: Resolver;
  /** Replaceable for tests; defaults to the real policy in ip-policy.ts. */
  resolveSafe?: (host: string, resolve: Resolver) => Promise<string>;
  /** Replaceable for tests; defaults to 80 and 443. */
  allowedPorts?: ReadonlySet<number>;
  /** Idle timeout for each tunnel or request, in ms. */
  idleTimeoutMs?: number;
  /** Called for each blocked connection (for logging). */
  onBlocked?: (host: string, reason: string) => void;
}

export interface EgressProxy {
  port: number;
  url: string;
  close: () => Promise<void>;
}

/** Status text of blocked plain-http requests, so the app can tell a block from a real 403. */
export const BLOCKED_STATUS_TEXT = "Blocked By Egress Policy";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authorization",
  "proxy-authenticate",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Split "host:port" or "[v6]:port" from a CONNECT request line. */
export function splitHostPort(authority: string): { host: string; port: number } | null {
  const m = /^\[([^\]]+)\]:(\d+)$/.exec(authority) ?? /^([^:[\]]+):(\d+)$/.exec(authority);
  if (!m) return null;
  return { host: m[1] as string, port: Number(m[2]) };
}

export async function startEgressProxy(options: EgressProxyOptions = {}): Promise<EgressProxy> {
  const resolve = options.resolve ?? systemResolver;
  const resolveSafe = options.resolveSafe ?? resolveSafeAddress;
  const idle = options.idleTimeoutMs ?? 30_000;
  const ports = options.allowedPorts ?? ALLOWED_PORTS;

  async function allow(host: string, port: number): Promise<string> {
    if (!ports.has(port)) throw new Error(`port ${port} is not allowed`);
    return resolveSafe(host, resolve);
  }

  const server: Server = createServer(async (req, res) => {
    // Plain http:// requests arrive in absolute form: GET http://host/path HTTP/1.1
    let target: URL;
    try {
      target = new URL(req.url ?? "");
      if (target.protocol !== "http:") throw new Error("only http:// in plain proxy requests");
    } catch {
      res.writeHead(400, { "content-type": "text/plain" }).end("bad proxy request");
      return;
    }
    const port = Number(target.port || 80);
    let ip: string;
    try {
      ip = await allow(target.hostname, port);
    } catch (err) {
      options.onBlocked?.(target.hostname, (err as Error).message);
      res
        .writeHead(403, BLOCKED_STATUS_TEXT, { "content-type": "text/plain" })
        .end("blocked by a11ymend egress policy");
      return;
    }
    const headers = forwardHeaders(req);
    headers.host = target.host;
    const upstream = httpRequest({
      host: ip,
      port,
      method: req.method,
      path: `${target.pathname}${target.search}`,
      headers,
      setHost: false,
      timeout: idle,
    });
    upstream.on("response", (up) => {
      res.writeHead(up.statusCode ?? 502, up.statusMessage, up.headers);
      up.pipe(res);
    });
    upstream.on("timeout", () => upstream.destroy(new Error("upstream timeout")));
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end();
    });
    req.pipe(upstream);
  });

  // https:// and wss:// arrive as CONNECT host:443 tunnels.
  server.on("connect", async (req: IncomingMessage, client: Socket, head: Buffer) => {
    client.on("error", () => client.destroy());
    const hp = splitHostPort(req.url ?? "");
    if (!hp) {
      client.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    let ip: string;
    try {
      ip = await allow(hp.host, hp.port);
    } catch (err) {
      options.onBlocked?.(hp.host, (err as Error).message);
      client.end(
        `HTTP/1.1 403 ${BLOCKED_STATUS_TEXT}\r\ncontent-type: text/plain\r\n\r\nblocked by a11ymend egress policy`,
      );
      return;
    }
    const upstream = connect({ host: ip, port: hp.port });
    upstream.setTimeout(idle, () => upstream.destroy());
    client.setTimeout(idle, () => client.destroy());
    upstream.on("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on("error", () => client.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"));
    client.on("close", () => upstream.destroy());
  });

  // Plain ws:// upgrades are not supported; wss:// works through CONNECT.
  server.on("upgrade", (_req, socket: Socket) => {
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  });

  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

function forwardHeaders(req: IncomingMessage): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  const connectionTokens = String(req.headers.connection ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase());
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || HOP_BY_HOP.has(name) || connectionTokens.includes(name)) continue;
    out[name] = value;
  }
  return out;
}
