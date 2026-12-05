/**
 * a11ymend mark: two bars for the "11" in a11y (accessibility), then a tick for "mend" (fixed).
 * Decorative: the link around it carries the name "a11ymend".
 */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="3" y="4" width="3" height="16" fill="currentColor" />
      <rect x="9" y="4" width="3" height="16" fill="currentColor" />
      <path
        className="logo-tick"
        d="M14.5 12.5 L17.5 15.5 L22 8.5"
        fill="none"
        strokeWidth="3"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
