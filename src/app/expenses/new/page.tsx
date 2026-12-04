import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { buildCategoryHints, loadHintExpenses } from "@/lib/category-hints";
import { getDb } from "@/lib/db";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { firstName, loadOtherUsers } from "@/lib/users";
import { ExpenseForm } from "../expense-form";

export default async function NewExpensePage() {
  await connection(); // today's date must not be frozen at build time
  const session = await auth();
  const email = session?.user?.email ?? "";
  const others = email ? await loadOtherUsers(getDb(), email) : [];
  const today = todayIso(new Date());
  const hints = buildCategoryHints(await loadHintExpenses(getDb(), today), CATEGORIES, today);
  return (
    <main>
      <Link href="/expenses" className="back">→ הוצאות</Link>
      <header className="room-header" data-paint="ochre">
        <h1>הוספת הוצאה</h1>
      </header>
      <ExpenseForm
        categories={CATEGORIES}
        hints={hints}
        today={today}
        me={email ? { email, name: firstName(session?.user?.name, email) } : undefined}
        others={others}
        initial={{ amount: "", category: "", note: "", date: today, paidBy: email }}
      />
    </main>
  );
}
