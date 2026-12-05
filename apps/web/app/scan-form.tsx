"use client";

import { useActionState } from "react";
import { type ScanFormState, startScan } from "./actions";
import { Bracketed } from "./ui";

const initial: ScanFormState = { error: null, url: "" };

export function ScanForm() {
  const [state, action, pending] = useActionState(startScan, initial);
  const describedBy = state.error ? "url-help url-error" : "url-help";
  return (
    <form action={action} className="scan-form" noValidate>
      <label htmlFor="url">
        <span className="prompt" aria-hidden="true">
          ${" "}
        </span>
        a11ymend scan<span className="visually-hidden"> page url</span>
      </label>
      <input
        id="url"
        name="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        autoCapitalize="off"
        spellCheck={false}
        required
        defaultValue={state.url}
        aria-describedby={describedBy}
        aria-invalid={state.error ? true : undefined}
      />
      <button type="submit" disabled={pending}>
        <Bracketed>{pending ? "starting…" : "enter"}</Bracketed>
      </button>
      <p id="url-error" role="alert" className="alert form-error">
        {state.error ? `error: ${state.error}` : ""}
      </p>
    </form>
  );
}
