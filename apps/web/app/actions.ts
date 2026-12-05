"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "../lib/client-ip";
import { addFeedback, FeedbackError, SubmitError, submitScan } from "../lib/service";

export type ScanFormState = { error: string | null; url: string };

export async function startScan(_prev: ScanFormState, form: FormData): Promise<ScanFormState> {
  const url = String(form.get("url") ?? "");
  let id: string;
  try {
    ({ id } = await submitScan(url, clientIp(await headers())));
  } catch (err) {
    if (err instanceof SubmitError) return { error: err.message, url };
    console.error("[startScan]", err);
    return { error: "something went wrong on our side. please try again", url };
  }
  redirect(`/scans/${id}`);
}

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
    return { status: "saved", message: "saved. thanks, this helps improve the rules." };
  } catch (err) {
    if (err instanceof FeedbackError) return { status: "error", message: err.message };
    console.error("[reportWrongResult]", err);
    return { status: "error", message: "could not save the report. please try again" };
  }
}
