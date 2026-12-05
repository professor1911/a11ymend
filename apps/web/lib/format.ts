import type { Impact } from "@a11ymend/core";

export const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];

/** critical and serious get the alert colour; the word itself always carries the meaning. */
export const isUrgent = (impact: Impact) => impact === "critical" || impact === "serious";

export const FIX_LABEL: Record<string, string> = {
  "mark-decorative": 'likely decorative → alt=""',
  "describe-image": "needs alt text that describes the image",
};

export function seconds(ms: number | null | undefined): string {
  return ms == null ? "" : `${(ms / 1000).toFixed(1)}s`;
}

/** "2026-12-05 15:04 utc" */
export function utc(ms: number | string | null | undefined): string {
  if (ms == null) return "";
  const d = new Date(ms);
  return `${d.toISOString().slice(0, 16).replace("T", " ")} utc`;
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
