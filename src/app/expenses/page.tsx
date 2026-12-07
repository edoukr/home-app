import { auth } from "@/auth";
import { connectHrefFrom, loadConnectLine, loadReconnectLine } from "@/lib/gmail-accounts";
import { withFrom } from "@/lib/nav";
import { cookies } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { FlashToast } from "./flash-toast";
import { PendingLink } from "../pending-link";
import { countPending, pendingText } from "@/lib/bank-inbox";
import { loadBudgets } from "@/lib/budgets";
import { getDb } from "@/lib/db";
import { parseAllowlist } from "@/lib/allowlist";
import { addExpenseHref, buildCategoryView, buildMonthView, categoryHref, type MonthView, monthName, monthOf, parseMonth, shiftMonth } from "@/lib/expense-month";
import { listMonthExpenses, todayIso } from "@/lib/expenses";
import { riseupConfigured } from "@/lib/riseup";
import { loadFirstNames } from "@/lib/users";

type Item = MonthView["recent"][number]["items"][number];

function ExpenseRow({ item, back }: { item: Item; back: string }) {
  return (
    <li>
      <PendingLink href={withFrom(`/expenses/${item.id}`, back)} className="expense-row">
        <span className="expense-main">
          <strong>{item.category}</strong>
          <small>
            {item.note ? (
              <>
                <bdi>{item.note}</bdi>
                {" · "}
              </>
            ) : null}
            <bdi>{item.who}</bdi>
          </small>
        </span>
        <strong className="expense-amount">{item.amount}</strong>
      </PendingLink>
    </li>
  );
}

function DayList({ days, back }: { days: MonthView["recent"]; back: string }) {
  return (
    <>
      {days.map((d) => (
        <div key={d.date} className="day">
          <h3 className="day-title">{d.continued ? `${d.label} (המשך)` : d.label}</h3>
          <ul className="expense-list">
            {d.items.map((item) => (
              <ExpenseRow key={item.id} item={item} back={back} />
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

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
  const [expenses, previous, budgets, session] = await Promise.all([
    listMonthExpenses(db, month),
    listMonthExpenses(db, prev),
    loadBudgets(db),
    auth(),
  ]);
  const myEmail = session?.user?.email;
  // The person's own mail: asked for here, where receipts matter, not only in ניהול.
  const [pending, reconnect, names] = await Promise.all([
    riseupConfigured() ? countPending(db) : 0,
    loadReconnectLine(db, myEmail),
    loadFirstNames(db, expenses.map((e) => e.paidBy)),
  ]);
  const connect = reconnect ? undefined : await loadConnectLine(db, myEmail);
  const connectHref = connectHrefFrom("/expenses");
  const view = buildMonthView(month, expenses, previous, names, today, budgets, [...parseAllowlist(process.env.ALLOWED_EMAILS)]);
  const catRaw = (await props.searchParams).cat;
  const catView = buildCategoryView(expenses, typeof catRaw === "string" ? catRaw : undefined, names, today);
  const href = (m: string) => (m === thisMonth ? "/expenses" : `/expenses?month=${m}`);

  return (
    <main className="month-screen">
      <header className="room-header" data-paint="ochre">
        <h1>חדר עבודה</h1>
        <div className="header-links">
          <Link href="/expenses/bills" className="header-link">חשבונות</Link>
          <Link href="/expenses/trends" className="header-link">מגמות</Link>
          <Link href={withFrom("/expenses/budgets", "/expenses")} className="header-link">תקציב</Link>
        </div>
        <div className="month-nav">
          <PendingLink href={href(prev)} className="month-step" aria-label={`חודש קודם, ${monthName(prev)}`}>→</PendingLink>
          <h2 className="month-title">{view.title}</h2>
          {month < thisMonth ? (
            <PendingLink href={href(next)} className="month-step" aria-label={`חודש הבא, ${monthName(next)}`}>←</PendingLink>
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

      {reconnect && (
        <p className="home-last" data-testid="expenses-gmail-reconnect">
          {reconnect.text} · <a href={connectHref} className="text-button">{reconnect.linkText} ←</a>
        </p>
      )}
      {connect && (
        <p className="home-last" data-testid="expenses-gmail-connect">
          <a href={connectHref} className="text-button">{connect.text} ←</a>
        </p>
      )}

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
      ) : catView ? (
        <section aria-labelledby="cat-title">
          <h2 id="cat-title" className="section-title" data-testid="cat-title">{catView.title}</h2>
          <PendingLink href={href(month)} className="cat-clear" data-testid="cat-clear">כל הקטגוריות ✕</PendingLink>
          {catView.count === 0 ? (
            <div className="empty">אין הוצאות בקטגוריה הזאת החודש</div>
          ) : (
            <DayList days={catView.days} back={categoryHref(month, catView.category, thisMonth)} />
          )}
        </section>
      ) : (
        <>
          <section aria-labelledby="recent">
            <h2 id="recent" className="section-title">אחרונות</h2>
            <div data-testid="recent-list">
              <DayList days={view.recent} back={href(month)} />
            </div>
          </section>

          <section aria-labelledby="by-category">
            <h2 id="by-category" className="section-title">לפי קטגוריה</h2>
            <ul className="cat-bars">
              {view.categories.map((c) => (
                <li key={c.name} data-over={c.over}>
                  <PendingLink href={categoryHref(month, c.name, thisMonth)} className="cat-link" aria-label={`${c.name}, ${c.amount}`}>
                    <span className="cat-name">{c.name}</span>
                    <span className="cat-amount">{c.amount}</span>
                    <span className="cat-go" aria-hidden="true">←</span>
                    <span className="cat-track" aria-hidden="true">
                      <span className="cat-fill" style={{ width: `${Math.round(c.ratio * 100)}%` }} />
                    </span>
                  </PendingLink>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="who-paid">
            <h2 id="who-paid" className="section-title">מי שילם</h2>
            <div className="split-bar" aria-hidden="true">
              {view.payers.map((p) => (
                <span key={p.key} className="split-segment" data-i={p.color} style={{ flexGrow: p.share }} />
              ))}
            </div>
            <ul className="split-legend">
              {view.payers.map((p) => (
                <li key={p.key} data-i={p.color}>
                  <span className="swatch" data-i={p.color} aria-hidden="true" />
                  {p.name} {p.amount}
                </li>
              ))}
            </ul>
          </section>

          {view.earlier.length > 0 && (
            <section aria-labelledby="all-expenses">
              <h2 id="all-expenses" className="section-title">שאר ההוצאות</h2>
              <DayList days={view.earlier} back={href(month)} />
            </section>
          )}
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
