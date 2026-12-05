"use client";

import { useActionState, useId, useState } from "react";
import { type FeedbackState, reportWrongResult } from "../../actions";
import { Bracketed } from "../../ui";

const initial: FeedbackState = { status: "idle", message: "" };

/** "report wrong result": a button that opens a small form with an optional comment. */
export function ReportWrong({ scanId, fingerprint, ruleId }: { scanId: string; fingerprint: string; ruleId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportWrongResult, initial);
  const formId = useId();
  const commentId = useId();

  if (state.status === "saved") {
    return (
      <p className="feedback ok" role="status">
        {state.message}
      </p>
    );
  }

  return (
    <div className="feedback">
      <button type="button" aria-expanded={open} aria-controls={formId} onClick={() => setOpen((o) => !o)}>
        <Bracketed>report wrong result</Bracketed>
      </button>
      <form id={formId} action={action} hidden={!open}>
        <input type="hidden" name="scanId" value={scanId} />
        <input type="hidden" name="fingerprint" value={fingerprint} />
        <input type="hidden" name="ruleId" value={ruleId} />
        <label htmlFor={commentId}>what's wrong? (optional, max 1000 characters)</label>
        <textarea id={commentId} name="comment" rows={3} maxLength={1000} />
        <p>
          saves the rule, the element fingerprint, the page url and your comment.{" "}
          <button type="submit" disabled={pending}>
            <Bracketed>{pending ? "sending…" : "send"}</Bracketed>
          </button>
        </p>
      </form>
      <p role="status" className={state.status === "error" ? "alert" : undefined}>
        {state.status === "error" ? `error: ${state.message}` : ""}
      </p>
    </div>
  );
}
