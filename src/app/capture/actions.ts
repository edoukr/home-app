"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { CAPTURE_ERRORS, saveCapture, type Capture, type SaveResult } from "@/lib/capture";
import { getDb } from "@/lib/db";
import { loadMyName } from "@/lib/users";

/** "שמירה" on the understood lines. */
export async function saveCaptureAction(capture: Capture): Promise<SaveResult> {
  const user = (await auth())?.user;
  if (!user?.email) return { ok: false, error: CAPTURE_ERRORS.login };
  const db = getDb();
  const result = await saveCapture(db, capture, user.email, await loadMyName(db, user.email, user.name));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
