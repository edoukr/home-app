"use server";

import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { CATEGORIES } from "@/lib/expenses";
import { saveBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";

export type BudgetFormState = {
  errors?: Record<string, string>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export async function saveBudgetsAction(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(CATEGORIES.map((c) => [c, String(formData.get(c) ?? "")]));
  if (!email) redirect("/login");
  const result = await saveBudgets(getDb(), values, email);
  if (result.ok) redirect(afterSave(formData.get("from"), "/expenses"), RedirectType.replace);
  return { errors: result.errors, values };
}
