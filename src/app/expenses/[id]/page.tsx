import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { RefreshOnMount } from "@/app/settings/refresh-on-mount";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { budgetInputText } from "@/lib/budgets";
import { CATEGORIES, getExpense, todayIso } from "@/lib/expenses";
import { auth } from "@/auth";
import { firstName, loadOtherUsers } from "@/lib/users";
import { DeleteButton } from "../delete-button";
import { ExpenseForm } from "../expense-form";

export async function generateMetadata(props: PageProps<"/expenses/[id]">) {
  await connection();
  const expense = await getExpense(getDb(), (await props.params).id);
  return { title: expense ? "עריכת הוצאה" : "ההוצאה נמחקה" };
}

export default async function EditExpensePage(props: PageProps<"/expenses/[id]">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  const { id } = await props.params;
  const expense = await getExpense(getDb(), id);
  if (!expense) {
    // Deleted on the other phone: say so and keep the person in משרד.
    return (
      <main>
        <BackLink href="/expenses" from={from} />
        <header className="room-header" data-paint="ochre"><h1>ההוצאה נמחקה</h1></header>
        <RefreshOnMount />
        <p className="todo-empty" data-testid="expense-gone"><Link href="/expenses">להוצאות</Link></p>
      </main>
    );
  }
  const session = await auth();
  const email = session?.user?.email ?? "";
  const others = email ? await loadOtherUsers(getDb(), email) : [];
  return (
    <main>
      <BackLink href="/expenses" from={from} />
      <header className="room-header" data-paint="ochre">
        <h1>עריכת הוצאה</h1>
      </header>
      <ExpenseForm
        from={from}
        id={expense.id}
        categories={CATEGORIES}
        today={todayIso(new Date())}
        me={email ? { email, name: firstName(session?.user?.name, email) } : undefined}
        others={others}
        initial={{
          amount: budgetInputText(expense.amount),
          category: expense.category,
          note: expense.note,
          date: expense.date,
          paidBy: expense.paidBy,
        }}
      />
      <div className="danger-zone">
        <DeleteButton id={expense.id} from={from} />
      </div>
    </main>
  );
}
