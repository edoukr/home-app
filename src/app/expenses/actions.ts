"use server";

import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";
import { addExpense, deleteExpense, updateExpense, type ExpenseField } from "@/lib/expenses";
import { loadOtherUsers, resolvePayer } from "@/lib/users";

export type FormState = {
  errors?: Partial<Record<ExpenseField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

/** Add (no `id` field) or edit (with `id`). Goes back to the month screen when saved. */
export async function saveExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(
    ["amount", "category", "note", "date", "paidBy"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  if (!email) return { errors: { amount: "צריך להתחבר מחדש" }, values };
  const id = String(formData.get("id") ?? "");
  const db = getDb();
  const result = id
    ? await updateExpense(db, id, values, new Date(), email)
    : await addExpense(db, resolvePayer(email, values.paidBy, await loadOtherUsers(db, email)), values);
  const next = afterSave(formData.get("from"), "/expenses");
  if (result.ok) redirect(next, RedirectType.replace);
  if ("notFound" in result) redirect(next, RedirectType.replace);
  return { errors: result.errors, values };
}

export async function deleteExpenseAction(formData: FormData) {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const id = String(formData.get("id") ?? "");
  if (id) await deleteExpense(getDb(), id, email);
  redirect(afterSave(formData.get("from"), "/expenses"), RedirectType.replace);
}
