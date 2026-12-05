import type { Impact } from "@a11ymend/core";

export const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];

/** critical and serious get the alert colour; the word itself always carries the meaning. */
export const isUrgent = (impact: Impact) => impact === "critical" || impact === "serious";

/** Fix types in plain words. Groups without a fix type use axe's own help text. */
export const FIX_LABEL: Record<string, string> = {
  "mark-decorative": 'Likely decorative: mark it with alt=""',
  "describe-image": "Add alt text that describes the image",
};

export function seconds(ms: number | null | undefined): string {
  return ms == null ? "" : `${(ms / 1000).toFixed(1)} s`;
}

/** "5 Dec 2026, 15:04 UTC" */
export function utc(ms: number | string | null | undefined): string {
  if (ms == null) return "";
  const d = new Date(ms);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${date}, ${d.toISOString().slice(11, 16)} UTC`;
}

export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    return url;
  }
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
