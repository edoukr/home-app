"use server";

import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { submitFeedback } from "@/lib/feedback";

export type FeedbackState = { sent?: boolean; error?: string; text?: string };

export async function sendFeedbackAction(_prev: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const email = (await auth())?.user?.email;
  const text = String(formData.get("text") ?? "");
  if (!email) return { error: "צריך להתחבר מחדש", text };
  const result = await submitFeedback(getDb(), email, { text, path: String(formData.get("path") ?? "/") });
  return result.ok ? { sent: true } : { error: result.error, text };
}
