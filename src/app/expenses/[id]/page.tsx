import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { CATEGORIES, getExpense } from "@/lib/expenses";
import { DeleteButton } from "../delete-button";
import { ExpenseForm } from "../expense-form";

export default async function EditExpensePage(props: PageProps<"/expenses/[id]">) {
  const { id } = await props.params;
  const expense = await getExpense(getDb(), id);
  if (!expense) notFound();
  return (
    <main>
      <Link href="/expenses" className="back">→ הוצאות</Link>
      <header className="room-header" data-paint="ochre">
        <h1>עריכת הוצאה</h1>
      </header>
      <ExpenseForm
        id={expense.id}
        categories={CATEGORIES}
        initial={{
          amount: String(expense.amount / 100),
          category: expense.category,
          note: expense.note,
          date: expense.date,
        }}
      />
      <div className="danger-zone">
        <DeleteButton id={expense.id} />
      </div>
    </main>
  );
}
