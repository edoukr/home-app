import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import { withFrom } from "@/lib/nav";
import { cookies } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { FlashToast } from "./flash-toast";
import { countPending, pendingText } from "@/lib/bank-inbox";
import { loadBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { addExpenseHref, buildMonthView, monthName, monthOf, parseMonth, shiftMonth } from "@/lib/expense-month";
import { listMonthExpenses, todayIso } from "@/lib/expenses";
import { riseupConfigured } from "@/lib/riseup";
import { loadFirstNames } from "@/lib/users";

export default async function ExpensesPage(props: PageProps<"/expenses">) {
  await connection();
  const today = todayIso(new Date());
  const thisMonth = monthOf(today);
  const raw = (await props.searchParams).month;
  const month = parseMonth(typeof raw === "string" ? raw : undefined) ?? thisMonth;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  const flashRaw = (await cookies()).get(FLASH_COOKIE)?.value;
  const flash = parseFlash(flashRaw);

  const db = getDb();
  const [expenses, previous, budgets] = await Promise.all([
    listMonthExpenses(db, month),
    listMonthExpenses(db, prev),
    loadBudgets(db),
  ]);
  const session = await auth();
  const admin = isAdmin(session?.user?.email, process.env.ADMIN_EMAILS);
  const pending = riseupConfigured() && admin ? await countPending(db) : 0;
  const names = await loadFirstNames(db, expenses.map((e) => e.paidBy));
  const view = buildMonthView(month, expenses, previous, names, today, budgets);
  const href = (m: string) => (m === thisMonth ? "/expenses" : `/expenses?month=${m}`);

  return (
    <main className="month-screen">
      <header className="room-header" data-paint="ochre">
        <h1>חדר עבודה</h1>
        <div className="header-links">
          <Link href="/expenses/trends" className="header-link">מגמות</Link>
          <Link href={withFrom("/expenses/budgets", "/expenses")} className="header-link">תקציב</Link>
        </div>
        <div className="month-nav">
          <Link href={href(prev)} className="month-step" aria-label={`חודש קודם, ${monthName(prev)}`}>→</Link>
          <h2 className="month-title">{view.title}</h2>
          {month < thisMonth ? (
            <Link href={href(next)} className="month-step" aria-label={`חודש הבא, ${monthName(next)}`}>←</Link>
          ) : (
            <span className="month-step" aria-hidden="true" />
          )}
        </div>
        <p className="month-total" data-testid="month-total">{view.total}</p>
        <p className="month-summary" data-testid="month-summary">{view.summary}</p>
        {view.budgetLine && (
          <p className="budget-line" data-over={view.budgetLine.over} data-testid="budget-line">
            {view.budgetLine.text}
          </p>
        )}
      </header>

      {pending > 0 && (
        <Link href="/expenses/inbox" className="inbox-strip" data-testid="inbox-strip">
          <span>{pendingText(pending)}</span>
          <span aria-hidden="true">←</span>
        </Link>
      )}

      {view.count === 0 ? (
        <div className="empty">
          <strong>אין הוצאות בחודש הזה</strong>
          לחצו על ״הוספת הוצאה״ כדי להתחיל.
        </div>
      ) : (
        <>
          <section aria-labelledby="who-paid">
            <h2 id="who-paid" className="section-title">מי שילם</h2>
            <div className="split-bar" aria-hidden="true">
              {view.payers.map((p, i) => (
                <span key={p.key} className="split-segment" data-i={i} style={{ flexGrow: p.share }} />
              ))}
            </div>
            <ul className="split-legend">
              {view.payers.map((p, i) => (
                <li key={p.key} data-i={i}>
                  <span className="swatch" data-i={i} aria-hidden="true" />
                  {p.name} {p.amount}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="by-category">
            <h2 id="by-category" className="section-title">לפי קטגוריה</h2>
            <ul className="cat-bars">
              {view.categories.map((c) => (
                <li key={c.name} data-over={c.over}>
                  <span className="cat-name">{c.name}</span>
                  <span className="cat-amount">{c.amount}</span>
                  <span className="cat-track" aria-hidden="true">
                    <span className="cat-fill" style={{ width: `${Math.round(c.ratio * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="recent">
            <h2 id="recent" className="section-title">אחרונות</h2>
            {view.days.map((d) => (
              <div key={d.date} className="day">
                <h3 className="day-title">{d.label}</h3>
                <ul className="expense-list">
                  {d.items.map((item) => (
                    <li key={item.id}>
                      <Link href={withFrom(`/expenses/${item.id}`, href(month))} className="expense-row">
                        <span className="expense-main">
                          <strong>{item.category}</strong>
                          <small>{item.detail}</small>
                        </span>
                        <strong className="expense-amount">{item.amount}</strong>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}

      <p className="month-projects-note" data-testid="projects-note">
        עלויות של פרויקטים נספרות בנפרד, ולא נכללות בסכום החודשי.
      </p>

      {flash && <FlashToast key={flashRaw} flash={flash} />}
      <Link href={addExpenseHref(month, today)} className="button add-fab">+ הוספת הוצאה</Link>
    </main>
  );
}
