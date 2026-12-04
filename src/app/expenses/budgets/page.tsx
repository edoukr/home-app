import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { budgetInputText, loadBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { CATEGORIES } from "@/lib/expenses";
import { BudgetForm } from "./budget-form";

export default async function BudgetsPage(props: PageProps<"/expenses/budgets">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const budgets = await loadBudgets(getDb());
  const initial = Object.fromEntries(CATEGORIES.map((c) => [c, budgetInputText(budgets[c])]));
  return (
    <main>
      <BackLink href="/expenses" from={from} />
      <header className="room-header" data-paint="ochre">
        <h1>תקציב חודשי</h1>
        <p>סכום לכל קטגוריה. ריק = בלי תקציב.</p>
      </header>
      <BudgetForm from={from} categories={CATEGORIES} initial={initial} />
    </main>
  );
}
