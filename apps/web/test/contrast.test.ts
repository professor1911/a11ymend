import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Every text colour in globals.css must reach WCAG AA (4.5:1) on the background, in both themes. */
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function themeVars(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--(\w+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const dark = themeVars(css.slice(0, css.indexOf("@media (prefers-color-scheme: light)")));
const light = themeVars(css.slice(css.indexOf("@media (prefers-color-scheme: light)")));

describe.each([
  ["dark", dark],
  ["light", light],
])("%s theme", (_name, vars) => {
  it("has exactly four colours", () => {
    expect(Object.keys(vars).sort()).toEqual(["accent", "alert", "bg", "fg"]);
  });
  it.each(["fg", "accent", "alert"])("%s on bg is at least 4.5:1", (name) => {
    expect(ratio(vars[name] as string, vars.bg as string)).toBeGreaterThanOrEqual(4.5);
  });
});

it("uses no gradients, shadows, rounded corners, animations or web fonts", () => {
  expect(css).not.toMatch(
    /gradient\(|box-shadow|text-shadow|border-radius:\s*[1-9]|@keyframes|@font-face|transition:(?!\s*none)/,
  );
});
