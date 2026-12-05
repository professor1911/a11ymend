"use client";

import { useState } from "react";

/**
 * A plain HTML form that posts to /scan and works without JavaScript.
 * With JavaScript, it only adds a pending state so people don't submit twice.
 */
export function ScanForm({ defaultUrl, error }: { defaultUrl: string; error: string | null }) {
  const [pending, setPending] = useState(false);
  const describedBy = error ? "url-note url-error" : "url-note";
  return (
    <form id="scan" method="post" action="/scan" className="scan-form" onSubmit={() => setPending(true)}>
      <label htmlFor="url">Page URL</label>
      <div className="scan-row">
        <input
          id="url"
          name="url"
          type="url"
          required
          inputMode="url"
          autoComplete="url"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="https://example.com"
          defaultValue={defaultUrl}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
        />
        <button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Starting…" : "Scan"}
        </button>
      </div>
      {error && (
        <p id="url-error" className="form-error" role="alert">
          {error}
        </p>
      )}
      <p id="url-note" className="note">
        Public pages only · 5 scans per hour · results deleted after 30 days
      </p>
    </form>
  );
}
