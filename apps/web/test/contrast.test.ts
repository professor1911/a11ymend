import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Design rules for globals.css: same four-colour palette, AA contrast, minimal styling. */
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

type Rgb = [number, number, number];
const hexToRgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;

const luminance = ([r, g, b]: Rgb) => {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** color-mix(in srgb, A p%, B) */
const mix = (a: Rgb, b: Rgb, p: number): Rgb => a.map((v, i) => Math.round(v * p + (b[i] as number) * (1 - p))) as Rgb;

function themeVars(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--(\w+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const lightAt = css.indexOf("@media (prefers-color-scheme: light)");
const dark = themeVars(css.slice(0, lightAt));
const light = themeVars(css.slice(lightAt));
const mutedPct = Number(/--muted:\s*color-mix\(in srgb, var\(--fg\) (\d+)%, var\(--bg\)\)/.exec(css)?.[1]) / 100;

describe.each([
  ["dark", dark],
  ["light", light],
])("%s theme", (_name, vars) => {
  const c = (name: string) => hexToRgb(vars[name] as string);

  it("keeps exactly the four palette colours", () => {
    expect(Object.keys(vars).sort()).toEqual(["accent", "alert", "bg", "fg"]);
  });

  it.each(["fg", "accent", "alert"])("%s on bg is at least 4.5:1", (name) => {
    expect(ratio(c(name), c("bg"))).toBeGreaterThanOrEqual(4.5);
  });

  it("muted text (fg mixed into bg) is still at least 4.5:1", () => {
    expect(mutedPct).toBeGreaterThan(0);
    expect(ratio(mix(c("fg"), c("bg"), mutedPct), c("bg"))).toBeGreaterThanOrEqual(4.5);
  });

  it("the Scan button text (bg on accent) is at least 4.5:1", () => {
    expect(ratio(c("bg"), c("accent"))).toBeGreaterThanOrEqual(4.5);
  });
});

it("introduces no other colours", () => {
  const hexes = new Set(css.match(/#[0-9a-f]{3,8}\b/gi)?.map((h) => h.toLowerCase()));
  expect(hexes.size).toBe(8);
  expect(css).not.toMatch(/\brgba?\(|\bhsla?\(|\boklch\(/);
});

it("uses Atkinson Hyperlegible, self-hosted, with system fonts as fallback", () => {
  expect(css).toMatch(/--sans:\s*"Atkinson Hyperlegible Next Variable", system-ui, [^;]*sans-serif;/);
  expect(css).toMatch(/--mono:\s*"Atkinson Hyperlegible Mono Variable", ui-monospace, [^;]*monospace;/);
  expect(css).toMatch(/font-family:\s*var\(--sans\)/);
  // Fonts come from the npm packages imported in layout.tsx, never from a font CDN.
  expect(css).not.toMatch(/@font-face|@import|fonts\.googleapis|fonts\.gstatic|use\.typekit/);
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  expect(layout).toContain('import "@fontsource-variable/atkinson-hyperlegible-next";');
  expect(layout).toContain('import "@fontsource-variable/atkinson-hyperlegible-mono";');
});

it("uses no gradients, shadows, rounded corners, animations or background images", () => {
  expect(css).not.toMatch(
    /gradient\(|box-shadow|text-shadow|border-radius:\s*[1-9]|@keyframes|transition:(?!\s*none)|animation:(?!\s*none)|background-image|url\(/,
  );
});

it("caps h1 with clamp() at 1.75rem and h2 at 1.125rem", () => {
  expect(css).toMatch(/h1 \{\n\s*font-size: clamp\([^)]*1\.75rem\)/);
  expect(css).toMatch(/h2 \{\n\s*font-size: 1\.125rem/);
});

it("draws the favicon only with palette colours, in both themes", () => {
  const icon = readFileSync(new URL("../app/icon.svg", import.meta.url), "utf8").toLowerCase();
  const palette = new Set([...Object.values(dark), ...Object.values(light)].map((h) => h.toLowerCase()));
  const used = icon.match(/#[0-9a-f]{6}\b/g) ?? [];
  expect(used.length).toBeGreaterThan(0);
  for (const hex of used) expect(palette.has(hex), hex).toBe(true);
  expect(icon).toContain("prefers-color-scheme: dark");
});
