import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { auth } from "@/auth";
import { buildCategoryHints, loadHintExpenses } from "@/lib/category-hints";
import { getDb } from "@/lib/db";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { loadMyName, loadOtherUsers } from "@/lib/users";
import { ExpenseForm } from "../expense-form";

export default async function NewExpensePage(props: PageProps<"/expenses/new">) {
  const from = safeFrom((await props.searchParams).from);
  await connection(); // today's date must not be frozen at build time
  const session = await auth();
  const email = session?.user?.email ?? "";
  const others = email ? await loadOtherUsers(getDb(), email) : [];
  const today = todayIso(new Date());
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
        me={email ? { email, name: await loadMyName(getDb(), email, session?.user?.name) } : undefined}
        others={others}
        initial={{ amount: "", category: "", note: "", date: today, paidBy: email }}
      />
    </main>
  );
}
