import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { buildCategoryHints, loadHintExpenses } from "@/lib/category-hints";
import { getDb } from "@/lib/db";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { pastMonthDate } from "@/lib/expense-month";
import { ExpenseForm } from "../expense-form";

export default async function NewExpensePage(props: PageProps<"/expenses/new">) {
  const query = await props.searchParams;
  const from = safeFrom(query.from);
  await connection(); // today's date must not be frozen at build time
  const today = todayIso(new Date());
  const pastDate = pastMonthDate(query.month, today);
  const hints = buildCategoryHints(await loadHintExpenses(getDb(), today), CATEGORIES, today);
  return (
    <main>
      <BackLink href="/expenses" from={from} />
      <header className="room-header" data-paint="ochre">
        <h1>הוספת הוצאה</h1>
      </header>
      <ExpenseForm
        from={from}
        categories={CATEGORIES}
        hints={hints}
        today={today}
        pastDate={pastDate}
        initial={{ amount: "", category: "", note: "", date: pastDate ?? today }}
      />
    </main>
  );
}
