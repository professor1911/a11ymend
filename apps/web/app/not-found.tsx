import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>This page doesn't exist. Scan results are deleted after 30 days.</p>
      <p>
        <a href="/">Start a new scan</a>
      </p>
    </>
  );
}
