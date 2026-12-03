import Link from "next/link";
import { connection } from "next/server";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { ExpenseForm } from "../expense-form";

export default async function NewExpensePage() {
  await connection(); // today's date must not be frozen at build time
  return (
    <main>
      <Link href="/expenses" className="back">→ הוצאות</Link>
      <header className="room-header" data-paint="ochre">
        <h1>הוצאה חדשה</h1>
      </header>
      <ExpenseForm
        categories={CATEGORIES}
        initial={{ amount: "", category: "", note: "", date: todayIso(new Date()) }}
      />
    </main>
  );
}
