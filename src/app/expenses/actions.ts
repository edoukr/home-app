"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addExpense, deleteExpense, updateExpense, type ExpenseField } from "@/lib/expenses";

export type FormState = {
  errors?: Partial<Record<ExpenseField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

/** Add (no `id` field) or edit (with `id`). Goes back to the month screen when saved. */
export async function saveExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(
    ["amount", "category", "note", "date"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  if (!email) return { errors: { amount: "צריך להתחבר מחדש" }, values };
  const id = String(formData.get("id") ?? "");
  const result = id ? await updateExpense(getDb(), id, values) : await addExpense(getDb(), email, values);
  if (result.ok) redirect("/expenses");
  if ("notFound" in result) redirect("/expenses");
  return { errors: result.errors, values };
}

export async function deleteExpenseAction(formData: FormData) {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const id = String(formData.get("id") ?? "");
  if (id) await deleteExpense(getDb(), id);
  redirect("/expenses");
}
