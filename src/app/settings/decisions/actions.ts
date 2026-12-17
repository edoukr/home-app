"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { decide } from "@/lib/deck";

export type DecideState = { error?: string };

/** One tap in the deck: `choice` is "option:A", "text" (with the `text` field), "no" or "later". */
export async function decideAction(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const email = await requireAdmin();
  const [pick, option] = String(formData.get("choice") ?? "").split(":");
  const result = await decide(getDb(), email, {
    deck: String(formData.get("deck") ?? ""),
    issue: Number(formData.get("issue")),
    pick,
    option,
    text: pick === "text" ? String(formData.get("text") ?? "") : undefined,
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings/decisions");
  return {};
}
