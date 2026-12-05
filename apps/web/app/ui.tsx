import type { ReactNode } from "react";

/** A row of box-drawing characters, drawn by CSS so it is not page content. */
export function Rule() {
  return <div className="rule" aria-hidden="true" />;
}

/** Text that looks like [ label ]; the brackets are hidden from screen readers. */
export function Bracketed({ children }: { children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true">[ </span>
      {children}
      <span aria-hidden="true"> ]</span>
    </>
  );
}

export const DISCLAIMER_SHORT =
  "a11ymend helps find and fix accessibility issues. automated checks catch only part of wcag issues; " +
  "test with a keyboard and a screen reader too. results are not a compliance certificate.";
