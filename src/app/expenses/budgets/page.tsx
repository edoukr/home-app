import { safeFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { connection } from "next/server";
import { budgetHints, budgetInputText, loadBudgets, suggestionPlaceholders } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { monthOf, shiftMonth } from "@/lib/expense-month";
import { listRangeExpenses } from "@/lib/expense-trends";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { BudgetForm } from "./budget-form";

export const metadata = { title: "משרד · תקציבים" };

export default async function BudgetsPage(props: PageProps<"/expenses/budgets">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const db = getDb();
  const budgets = await loadBudgets(db);
  const thisMonth = monthOf(todayIso(new Date()));
  const history = await listRangeExpenses(db, shiftMonth(thisMonth, -3), shiftMonth(thisMonth, -1));
  const hints = budgetHints(history, thisMonth);
  const saved = Object.fromEntries(CATEGORIES.map((c) => [c, budgetInputText(budgets[c])]));
  // With no budget yet, the averages are only grey placeholders. Nothing is saved until a box is filled.
  const placeholders = suggestionPlaceholders(hints, budgets);
  return (
    <main>
      <RoomBand room="office" paint="ochre" title="משרד" />
      <RoomTabs room="office" current="budgets" />
      <BudgetForm from={from} categories={CATEGORIES} initial={saved} saved={saved} placeholders={placeholders} hints={hints} />
    </main>
  );
}
