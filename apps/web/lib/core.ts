import type * as Core from "@a11ymend/core";

/**
 * Load @a11ymend/core with Node's own import() at runtime instead of bundling it.
 * It drives Playwright and reads files, which bundlers should not trace or inline.
 * Types still come from the package.
 */
let loaded: Promise<typeof Core> | undefined;

export function loadCore(): Promise<typeof Core> {
  loaded ??= import(/* turbopackIgnore: true */ /* webpackIgnore: true */ "@a11ymend/core");
  return loaded;
}
