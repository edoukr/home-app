import Link from "next/link";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { findSection } from "@/lib/sections";
import { ExpenseForm } from "./expense-form";

export default function ExpensesPage() {
  const section = findSection("expenses")!;
  return (
    <main>
      <Link href="/" className="back">→ כל החדרים</Link>
      <header className="room-header" data-paint={section.paint}>
        <h1>{section.title}</h1>
        <p>{section.room}</p>
      </header>
      <ExpenseForm categories={CATEGORIES} today={todayIso(new Date())} />
    </main>
  );
}
