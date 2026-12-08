import { existsSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ScanError } from "./types";

/**
 * Turn user input into a URL the browser can open.
 * - http(s) URLs are used as-is.
 * - Existing local files become file:// URLs.
 * - Bare hostnames like "example.com" get https:// added.
 */
export function resolveTarget(input: string, cwd: string = process.cwd()): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new ScanError("INVALID_TARGET", "No target given. Pass a URL or a path to an HTML file.");

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed);
    } catch (cause) {
      throw new ScanError("INVALID_TARGET", `Not a valid URL: ${trimmed}`, { cause });
    }
  }
  if (/^file:\/\//i.test(trimmed)) return new URL(trimmed);

  const filePath = resolve(cwd, trimmed);
  if (existsSync(filePath)) {
    if (!statSync(filePath).isFile()) {
      throw new ScanError("INVALID_TARGET", `Not a file: ${filePath}`);
    }
    return pathToFileURL(filePath);
  }

  // "example.com" or "shop.example.com/products", but not "page.html", "./x", "/x", "dir\x" or "C:\x".
  const looksLikeFile = /\.(x?html?|htm)$/i.test(trimmed) || /^[./\\]/.test(trimmed) || trimmed.includes("\\");
  if (!looksLikeFile && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return new URL(`https://${trimmed}`);
  }
  throw new ScanError("TARGET_NOT_FOUND", `File not found: ${filePath}`);
}

/**
 * The part of a URL used for fingerprints: path for web pages, file name for local files.
 * With `withQuery`, the query string is kept too (for sites where `?p=1` and `?p=2` are different pages).
 */
export function pageKey(url: URL, options: { withQuery?: boolean | undefined } = {}): string {
  if (url.protocol === "file:") return basename(decodeURIComponent(url.pathname));
  return (url.pathname || "/") + (options.withQuery ? url.search : "");
}
