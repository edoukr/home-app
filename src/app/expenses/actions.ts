"use server";

import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addExpense, type ExpenseField } from "@/lib/expenses";

export type FormState = {
  saved?: boolean;
  errors?: Partial<Record<ExpenseField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export async function saveExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(
    ["amount", "category", "note", "date"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  if (!email) return { errors: { amount: "צריך להתחבר מחדש" }, values };
  const result = await addExpense(getDb(), email, values);
  return result.ok ? { saved: true } : { errors: result.errors, values };
}
