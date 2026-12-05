"use server";

import { headers } from "next/headers";
import { clientIp } from "../lib/client-ip";
import { addFeedback, FeedbackError } from "../lib/service";

export type FeedbackState = { status: "idle" | "saved" | "error"; message: string };

export async function reportWrongResult(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  try {
    addFeedback(
      {
        scanId: String(form.get("scanId") ?? ""),
        fingerprint: String(form.get("fingerprint") ?? ""),
        ruleId: String(form.get("ruleId") ?? ""),
        comment: String(form.get("comment") ?? ""),
      },
      clientIp(await headers()),
    );
    return { status: "saved", message: "Thanks, your report was saved." };
  } catch (err) {
    if (err instanceof FeedbackError) return { status: "error", message: err.message };
    console.error("[reportWrongResult]", err);
    return { status: "error", message: "Could not save the report. Please try again." };
  }
}
