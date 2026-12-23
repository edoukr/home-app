"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { deletedFlash, flashShownOn, savedFlash } from "@/lib/expense-flash";
import { afterSave, safeFrom } from "@/lib/nav";
import { addExpense, deleteExpense, restoreExpense, todayIso, updateExpense, type ExpenseField } from "@/lib/expenses";
import { retickItemsOfExpense, syncItemsToExpense, untickItemsOfExpense } from "@/lib/projects";
import { recordAdd } from "@/lib/usage-events";
import { userLabel } from "@/lib/web-metrics";
import { setFlash } from "./flash-cookie";
import { allowedPayer, loadOtherUsers, resolvePayer } from "@/lib/users";

export type FormState = {
  errors?: Partial<Record<ExpenseField, string>>;
  /** The expense being edited was deleted by the other person meanwhile. */
  gone?: boolean;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
  /** Saved: where the form goes next (the client steps back in history when it can). */
  done?: string;
};

/** Add (no `id` field) or edit (with `id`). Goes back to the month screen when saved. */
export async function saveExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(
    ["amount", "category", "note", "date", "paidBy"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  if (!email) return { errors: { amount: "צריך להתחבר מחדש" }, values };
  // "Save as a new expense" after the old one was deleted: same form, without the id.
  // It keeps the old id, so an undo of that delete finds the id taken and adds no second copy.
  const asNew = !!formData.get("asNew");
  const id = String(formData.get("id") ?? "");
  const db = getDb();
  // What the edit form loaded: fields still equal to it were not touched and keep the stored value.
  const loaded = Object.fromEntries(
    ["amount", "category", "note", "date"].flatMap((k) => {
      const v = formData.get(`loaded_${k}`);
      return typeof v === "string" ? [[k, v]] : [];
    }),
  );
  const loadedPaidBy = formData.get("loaded_paidBy");
  const others = await loadOtherUsers(db, email);
  let result = id
    ? await updateExpense(
        db,
        id,
        values,
        new Date(),
        email,
        loadedPaidBy === values.paidBy ? "" : allowedPayer(email, values.paidBy, others),
        loaded,
      )
    : await addExpense(db, resolvePayer(email, values.paidBy, others), values);
  if (id && asNew && "notFound" in result) {
    result = await addExpense(db, resolvePayer(email, values.paidBy, others), values, new Date(), "manual", id);
  }
  const from = safeFrom(formData.get("from"));
  if (result.ok) {
    if (id) {
      if (asNew) await retickItemsOfExpense(db, id);
      else await syncItemsToExpense(db, result.expense);
    }
    if (!id || asNew) await recordAdd(db, "expense", formData.get("openMs"), userLabel(email), new Date());
    // The screen we return to may not show a toast, so drop the client cache: it must still show the change.
    revalidatePath("/", "layout");
    if (flashShownOn(from)) await setFlash(savedFlash(result.expense, from, todayIso(new Date())));
    return { done: afterSave(from, "/expenses") };
  }
  if ("notFound" in result) return { gone: true, values };
  return { errors: result.errors, values };
}

export async function deleteExpenseAction(formData: FormData) {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const deleted = id ? await deleteExpense(getDb(), id, email) : undefined;
  if (deleted) await untickItemsOfExpense(getDb(), id);
  const to = afterSave(formData.get("from"), "/expenses");
  revalidatePath("/", "layout");
  if (deleted && flashShownOn(to)) await setFlash(deletedFlash(deleted));
  redirect(to, RedirectType.replace);
}

/** The toast's "ביטול" after a delete: the same expense comes back. */
export async function undoDeleteAction(expense: unknown): Promise<void> {
  const email = (await auth())?.user?.email;
  if (!email) return;
  if (await restoreExpense(getDb(), expense, email)) {
    await retickItemsOfExpense(getDb(), (expense as { id: string }).id);
    revalidatePath("/", "layout");
  }
}
