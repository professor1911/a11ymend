import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** Works from both src/ (tests) and dist/ (published), which sit one level below package.json. */
export const VERSION: string = (require("../package.json") as { version: string }).version;
