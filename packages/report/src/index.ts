import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { ScanResult } from "@a11ymend/core";

export interface JsonReportOptions {
  /** Indent with 2 spaces. @default true */
  pretty?: boolean;
}

/** Serialize a scan result as a JSON report string (ends with a newline). */
export function toJsonReport(result: ScanResult, options: JsonReportOptions = {}): string {
  const pretty = options.pretty ?? true;
  return `${JSON.stringify(result, null, pretty ? 2 : undefined)}\n`;
}

/** Write a JSON report to disk, creating folders as needed. Returns the absolute path. */
export async function writeJsonReport(
  result: ScanResult,
  filePath: string,
  options: JsonReportOptions = {},
): Promise<string> {
  const abs = resolve(filePath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, toJsonReport(result, options), "utf8");
  return abs;
}
