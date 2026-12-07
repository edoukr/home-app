import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { billsView, loadBills } from "@/lib/bills";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { withFrom } from "@/lib/nav";

export default async function BillsPage() {
  await connection();
  const today = todayIso(new Date());
  const view = billsView(await loadBills(getDb(), today), today);

  return (
    <main className="month-screen">
      <BackLink href="/expenses" />
      <header className="room-header" data-paint="ochre">
        <h1>{view.title}</h1>
        {view.summary && <p data-testid="bills-summary">{view.summary}</p>}
      </header>
      {view.rows.length === 0 ? (
        <div className="empty">
          <strong>עוד אין חשבונות</strong>
          חשבון נכנס לכאן כשיש הוצאה בקטגוריה ״חשבונות״ עם שם כמו חשמל, מים, ארנונה, ועד בית, גז או אינטרנט.
        </div>
      ) : (
        <ul className="expense-list" data-testid="bills-list">
          {view.rows.map((r) => {
            const body = (
              <>
                <span className="expense-main">
                  <strong>{r.name}</strong>
                  <small>{[r.last, r.change, r.usual].filter(Boolean).join(" · ")}</small>
                </span>
                <strong className="expense-amount">{r.amount}</strong>
              </>
            );
            return (
              <li key={r.id} data-testid="bill-row" data-status={r.status}>
                {r.expenseId ? (
                  <Link href={withFrom(`/expenses/${r.expenseId}`, "/expenses/bills")} className="expense-row">
                    {body}
                  </Link>
                ) : (
                  <div className="expense-row">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
