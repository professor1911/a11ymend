import { readFile } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

/** Absolute path to a file in the repo's fixtures/ folder. */
export function fixture(name: string): string {
  return fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".xml": "application/xml",
  ".txt": "text/plain",
  ".gz": "application/gzip",
};

export interface SiteServer {
  origin: string;
  /** Every request: path and headers. */
  requests: { path: string; headers: IncomingHttpHeaders }[];
  close(): Promise<void>;
}

export interface SiteServerOptions {
  /** Folder to serve. @default fixtures/site */
  root?: string;
  /** If set, every request must send this Authorization header, or gets a 401. */
  auth?: string;
  /** Extra routes, checked before files. Return true when handled. */
  routes?: Record<string, (res: import("node:http").ServerResponse, origin: string) => void>;
}

/**
 * Serve a fixture folder on 127.0.0.1. `{{ORIGIN}}` in .xml/.txt files becomes the server's origin,
 * and `x.gz` serves `x` gzipped (for sitemap.xml.gz).
 */
export async function serveSite(options: SiteServerOptions = {}): Promise<SiteServer> {
  const root = options.root ?? fixture("site");
  const requests: SiteServer["requests"] = [];
  let origin = "";
  const server: Server = createServer(async (req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    requests.push({ path: req.url ?? "/", headers: req.headers });
    if (options.auth && req.headers.authorization !== options.auth) {
      res.writeHead(401, { "www-authenticate": 'Basic realm="test"' }).end("auth needed");
      return;
    }
    const route = options.routes?.[path];
    if (route) return route(res, origin);
    const gz = path.endsWith(".gz");
    const file = normalize(join(root, (gz ? path.slice(0, -3) : path).replace(/\/$/, "/index.html")));
    if (!file.startsWith(normalize(root))) return void res.writeHead(403).end();
    try {
      let body: Buffer = await readFile(file);
      const ext = extname(file);
      if (ext === ".xml" || ext === ".txt") body = Buffer.from(body.toString("utf8").replaceAll("{{ORIGIN}}", origin));
      if (gz) body = gzipSync(body);
      res.writeHead(200, { "content-type": TYPES[gz ? ".gz" : ext] ?? "application/octet-stream" }).end(body);
    } catch {
      res
        .writeHead(404, { "content-type": "text/html" })
        .end("<!doctype html><title>Not found</title><p>Not found</p>");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, requests, close: () => new Promise((r) => server.close(() => r())) };
}
