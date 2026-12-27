"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { CATEGORIES } from "@/lib/expenses";
import { LOADED_PREFIX, SHOWN_PREFIX, saveBudgets } from "@/lib/budgets";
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
  // What the form showed when it opened: only categories changed from this are written.
  const loaded = formData.has(LOADED_PREFIX + CATEGORIES[0])
    ? Object.fromEntries(CATEGORIES.map((c) => [c, String(formData.get(LOADED_PREFIX + c) ?? "")]))
    : undefined;
  const shown = formData.has(SHOWN_PREFIX + CATEGORIES[0])
    ? Object.fromEntries(CATEGORIES.map((c) => [c, String(formData.get(SHOWN_PREFIX + c) ?? "")]))
    : undefined;
  const result = await saveBudgets(getDb(), values, email, new Date(), loaded, shown);
  if (result.ok) {
    revalidatePath("/", "layout");
    const to = afterSave(formData.get("from"), "/expenses");
    // Only the month screen shows the toast; do not leave it waiting for later.
    if (to === "/expenses" || to.startsWith("/expenses?")) await setFlash(budgetsSavedFlash());
    return { done: to };
  }
  return { errors: result.errors, values };
}
