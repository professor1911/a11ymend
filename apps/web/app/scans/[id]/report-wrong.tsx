"use client";

import { useActionState, useId, useState } from "react";
import { type FeedbackState, reportWrongResult } from "../../actions";

const initial: FeedbackState = { status: "idle", message: "" };

/** "Report wrong result": a quiet text button that opens a small form with an optional comment. */
export function ReportWrong({ scanId, fingerprint, ruleId }: { scanId: string; fingerprint: string; ruleId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportWrongResult, initial);
  const formId = useId();
  const commentId = useId();

  if (state.status === "saved") {
    return (
      <p className="note" role="status">
        {state.message}
      </p>
    );
  }

  return (
    <div className="feedback">
      <button
        type="button"
        className="text-button"
        aria-expanded={open}
        aria-controls={formId}
        onClick={() => setOpen((o) => !o)}
      >
        Report wrong result
      </button>
      <form id={formId} action={action} hidden={!open}>
        <input type="hidden" name="scanId" value={scanId} />
        <input type="hidden" name="fingerprint" value={fingerprint} />
        <input type="hidden" name="ruleId" value={ruleId} />
        <label htmlFor={commentId}>What's wrong? (optional)</label>
        <textarea id={commentId} name="comment" rows={3} maxLength={1000} />
        <p className="note">Saves the rule, the element fingerprint, the page URL and your comment.</p>
        <button type="submit" className="secondary" disabled={pending}>
          {pending ? "Sending…" : "Send report"}
        </button>
      </form>
      <p role="status" className={state.status === "error" ? "form-error" : undefined}>
        {state.status === "error" ? state.message : ""}
      </p>
    </div>
  );
}
