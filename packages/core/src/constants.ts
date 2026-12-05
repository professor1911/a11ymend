export const DEFAULT_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_VIEWPORT = { width: 1280, height: 800 };

/**
 * Shown in every result and in CLI output. Wording is deliberate: never claim
 * compliance, certification or legal protection.
 */
export const DISCLAIMER =
  "a11ymend helps find and fix accessibility issues. Automated testing detects only some WCAG issues; " +
  "manual testing, including with assistive technologies, is still needed. This report does not certify compliance.";

/**
 * Root elements of common third-party widgets, left out by `ignoreThirdParty`.
 * Only UI the site owner usually cannot edit directly (map controls, captcha badges).
 * Keep this list short and specific; users can add more with `exclude`.
 */
export const THIRD_PARTY_SELECTORS: readonly string[] = [
  ".leaflet-control-container", // Leaflet map zoom/attribution controls
  ".gm-style", // Google Maps embed (JS API)
  ".mapboxgl-control-container", // Mapbox GL controls
  ".maplibregl-control-container", // MapLibre GL controls
  ".grecaptcha-badge", // Google reCAPTCHA badge
];
