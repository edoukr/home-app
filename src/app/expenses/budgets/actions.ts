"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { CATEGORIES } from "@/lib/expenses";
import { saveBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { budgetsSavedFlash } from "@/lib/expense-flash";
import { afterSave } from "@/lib/nav";
import { setFlash } from "../flash-cookie";

export type BudgetFormState = {
  errors?: Record<string, string>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
  /** Saved: where the form goes next. */
  done?: string;
};

export async function saveBudgetsAction(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const email = (await auth())?.user?.email;
  const values = Object.fromEntries(CATEGORIES.map((c) => [c, String(formData.get(c) ?? "")]));
  if (!email) redirect("/login");
  const result = await saveBudgets(getDb(), values, email);
  if (result.ok) {
    revalidatePath("/", "layout");
    const to = afterSave(formData.get("from"), "/expenses");
    // Only the month screen shows the toast; do not leave it waiting for later.
    if (to === "/expenses" || to.startsWith("/expenses?")) await setFlash(budgetsSavedFlash());
    return { done: to };
  }
  return { errors: result.errors, values };
}
