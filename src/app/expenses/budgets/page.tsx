import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { connection } from "next/server";
import { budgetHints, budgetInputText, fillFromAverage, loadBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { monthOf, shiftMonth } from "@/lib/expense-month";
import { listRangeExpenses } from "@/lib/expense-trends";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { BudgetForm } from "./budget-form";

export default async function BudgetsPage(props: PageProps<"/expenses/budgets">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const db = getDb();
  const budgets = await loadBudgets(db);
  const thisMonth = monthOf(todayIso(new Date()));
  const history = await listRangeExpenses(db, shiftMonth(thisMonth, -3), shiftMonth(thisMonth, -1));
  const hints = budgetHints(history, thisMonth);
  const saved = Object.fromEntries(CATEGORIES.map((c) => [c, budgetInputText(budgets[c])]));
  // With no budget yet, start from the averages. Nothing is saved until שמירה.
  const initial = Object.keys(budgets).length === 0 ? fillFromAverage(hints, saved) : saved;
  return (
    <main>
      <BackLink href="/expenses" from={from} />
      <header className="room-header" data-paint="ochre">
        <h1>משרד</h1>
        <p>תקציב חודשי: סכום לכל קטגוריה. ריק = בלי תקציב.</p>
      </header>
      <RoomTabs room="office" current="budgets" />
      <BudgetForm from={from} categories={CATEGORIES} initial={initial} hints={hints} />
    </main>
  );
}
