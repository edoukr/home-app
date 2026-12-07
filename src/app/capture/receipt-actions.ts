"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { PHOTO_ERRORS, savePhotoReceipt, type PhotoReview, type PhotoSaved } from "@/lib/receipt-photo";
import { loadMyName } from "@/lib/users";

/** "שמירה" on a receipt photo we read: one expense and the pantry items back in stock. */
export async function saveReceiptPhotoAction(review: PhotoReview): Promise<PhotoSaved> {
  const user = (await auth())?.user;
  if (!user?.email) return { ok: false, error: PHOTO_ERRORS.login };
  const db = getDb();
  const result = await savePhotoReceipt(db, review, user.email, await loadMyName(db, user.email, user.name));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
