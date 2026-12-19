"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { safeFrom } from "@/lib/nav";
import { addOrphanExpense, dismissOrphan } from "@/lib/receipt-history";

/** Back to the page the button was on (the receipt or the bank inbox). */
function back(formData: FormData): never {
  revalidatePath("/expenses", "layout");
  revalidatePath("/inventory/receipts", "layout");
  redirect(safeFrom(String(formData.get("back") ?? "")) || "/inventory/receipts");
}

/** "להוסיף הוצאה" on a receipt photo that no bank charge came for: an expense of the receipt's total. */
export async function addOrphanAction(formData: FormData) {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  await addOrphanExpense(getDb(), String(formData.get("id") ?? ""), email);
  back(formData);
}

/** "לא צריך": keep the receipt without an expense and stop asking. */
export async function dismissOrphanAction(formData: FormData) {
  if (!(await auth())?.user?.email) redirect("/login");
  await dismissOrphan(getDb(), String(formData.get("id") ?? ""));
  back(formData);
}
