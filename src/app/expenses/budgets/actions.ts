"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { CATEGORIES } from "@/lib/expenses";
import { saveBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";

export type BudgetFormState = {
  errors?: Record<string, string>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export async function saveBudgetsAction(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(CATEGORIES.map((c) => [c, String(formData.get(c) ?? "")]));
  if (!email) redirect("/login");
  const result = await saveBudgets(getDb(), values);
  if (result.ok) redirect("/expenses");
  return { errors: result.errors, values };
}
