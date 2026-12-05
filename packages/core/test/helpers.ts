import { fileURLToPath } from "node:url";

/** Absolute path to a file in the repo's fixtures/ folder. */
export function fixture(name: string): string {
  return fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
}
