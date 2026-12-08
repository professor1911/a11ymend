import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export { formatPageLine, formatSiteSummary, formatSummary } from "./format";
export type { RunIO } from "./run";
export { EXIT_ERROR, EXIT_ISSUES, EXIT_OK, hasIssuesAtOrAbove, run } from "./run";

/** True when `moduleUrl` is the script Node was started with (`node dist/index.js`). */
export function isDirectRun(moduleUrl: string, argv1: string | undefined = process.argv[1]): boolean {
  if (!argv1) return false;
  try {
    return moduleUrl === pathToFileURL(realpathSync(argv1)).href;
  } catch {
    return false;
  }
}

export const LIBRARY_ENTRY_MESSAGE =
  "This file is the a11ymend library entry point, not the command-line tool.\n" +
  "Run the CLI instead:\n" +
  "  npx a11ymend scan <url|file>      (or: node dist/bin.js scan <url|file>)\n" +
  "  npx a11ymend --help\n";

// This file is only imported, never run. If someone runs it directly, point them to the CLI.
if (isDirectRun(import.meta.url)) {
  process.stderr.write(LIBRARY_ENTRY_MESSAGE);
  process.exitCode = 2;
}
