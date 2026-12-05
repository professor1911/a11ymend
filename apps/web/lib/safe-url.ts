/**
 * Scan results come from inside the scanned page, which can tamper with axe-core's output.
 * Only link to rule docs on axe-core's own documentation site.
 */
export function trustedHelpUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "dequeuniversity.com" ? u.href : null;
  } catch {
    return null;
  }
}
