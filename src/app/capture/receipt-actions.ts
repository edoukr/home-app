"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { PHOTO_ERRORS, savePhotoReceipt, type PhotoReview, type PhotoSaved } from "@/lib/receipt-photo";
import { riseupConfigured } from "@/lib/riseup";
import { loadMyName } from "@/lib/users";

/** "שמירה" on a receipt photo we read: the pantry items back in stock; the expense comes with the bank charge (or now, without a bank). */
export async function saveReceiptPhotoAction(review: PhotoReview): Promise<PhotoSaved> {
  const user = (await auth())?.user;
  if (!user?.email) return { ok: false, error: PHOTO_ERRORS.login };
  const db = getDb();
  const result = await savePhotoReceipt(db, review, user.email, await loadMyName(db, user.email, user.name), new Date(), riseupConfigured());
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
