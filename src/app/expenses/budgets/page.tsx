import Link from "next/link";
import { connection } from "next/server";
import { budgetInputText, loadBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { CATEGORIES } from "@/lib/expenses";
import { BudgetForm } from "./budget-form";

export default async function BudgetsPage() {
  await connection();
  const budgets = await loadBudgets(getDb());
  const initial = Object.fromEntries(CATEGORIES.map((c) => [c, budgetInputText(budgets[c])]));
  return (
    <main>
      <Link href="/expenses" className="back">→ הוצאות</Link>
      <header className="room-header" data-paint="ochre">
        <h1>תקציב חודשי</h1>
        <p>סכום לכל קטגוריה. ריק = בלי תקציב.</p>
      </header>
      <BudgetForm categories={CATEGORIES} initial={initial} />
    </main>
  );
}
