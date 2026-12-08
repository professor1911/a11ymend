import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { ScanResult, SiteScanResult } from "@a11ymend/core";

export type { FixItem } from "./fixlist";
export { fixList } from "./fixlist";
export type { MarkdownOptions } from "./markdown";
export { toMarkdownSummary } from "./markdown";

export interface JsonReportOptions {
  /** Indent with 2 spaces. @default true */
  pretty?: boolean;
}

/** Serialize a scan result (single page or multi-page) as a JSON report string (ends with a newline). */
export function toJsonReport(result: ScanResult | SiteScanResult, options: JsonReportOptions = {}): string {
  const pretty = options.pretty ?? true;
  return `${JSON.stringify(result, null, pretty ? 2 : undefined)}\n`;
}

/** Write a text file, creating folders as needed. Returns the absolute path. */
export async function writeTextFile(filePath: string, content: string): Promise<string> {
  const abs = resolve(filePath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, content, "utf8");
  return abs;
}

/** Write a JSON report to disk, creating folders as needed. Returns the absolute path. */
export async function writeJsonReport(
  result: ScanResult | SiteScanResult,
  filePath: string,
  options: JsonReportOptions = {},
): Promise<string> {
  return writeTextFile(filePath, toJsonReport(result, options));
}
