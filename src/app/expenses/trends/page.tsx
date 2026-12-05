import { BackLink } from "@/app/back-link";
import type { CSSProperties } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { monthOf, monthTitle, parseMonth } from "@/lib/expense-month";
import {
  PERIODS,
  PERIOD_LABELS,
  buildTrendsView,
  listRangeExpenses,
  parsePeriod,
  periodMonths,
  previousMonths,
} from "@/lib/expense-trends";
import { todayIso } from "@/lib/expenses";

const first = <T,>(v: T | T[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TrendsPage(props: PageProps<"/expenses/trends">) {
  await connection();
  const params = await props.searchParams;
  const today = todayIso(new Date());
  const period = parsePeriod(first(params.period));
  const selected = parseMonth(first(params.sel));
  const months = periodMonths(period, monthOf(today));
  const before = previousMonths(period, months);

  const db = getDb();
  const [expenses, previous] = await Promise.all([
    listRangeExpenses(db, months[0], months.at(-1)!),
    listRangeExpenses(db, before[0], before.at(-1)!),
  ]);
  const view = buildTrendsView(period, months, expenses, previous, today, selected);
  const chosen = view.bars.find((b) => b.selected)!;
  const thisMonth = monthOf(today);

  return (
    <main className="month-screen">
      <BackLink href="/expenses" />
      <header className="room-header" data-paint="ochre">
        <h1>מגמות</h1>
        <p>איך ההוצאות מתפתחות לאורך זמן</p>
      </header>

      <nav className="period-switch" aria-label="תקופה">
        {PERIODS.map((p) => (
          <Link
            replace
            scroll={false}
            key={p}
            href={`/expenses/trends?period=${p}`}
            aria-current={p === period ? "page" : undefined}
            className="period-chip"
          >
            {PERIOD_LABELS[p]}
          </Link>
        ))}
      </nav>

      <section className="trend-stats" aria-label="סיכום">
        <div>
          <strong data-testid="trend-total">{view.total}</strong>
          <small>סך הכול</small>
        </div>
        <div>
          <strong data-testid="trend-average">{view.average}</strong>
          <small>ממוצע לחודש</small>
        </div>
        <div>
          <strong data-testid="trend-versus" data-up={view.versus?.up}>
            {view.versus ? view.versus.text.split(" ")[0] : "—"}
          </strong>
          <small>{view.versus ? view.versus.text.split(" ").slice(1).join(" ") : "אין תקופה להשוואה"}</small>
        </div>
      </section>

      <section aria-labelledby="by-month">
        <h2 id="by-month" className="section-title">לפי חודש</h2>
        <div className="trend-chart" dir="ltr">
          <span className="trend-avg-line" style={{ "--ratio": Math.min(1, Math.max(0, view.averageRatio)) } as CSSProperties} aria-hidden="true" />
          {view.bars.map((b) => (
            <Link
              replace
              scroll={false}
              key={b.month}
              href={`/expenses/trends?period=${period}&sel=${b.month}`}
              className="trend-bar"
              data-selected={b.selected}
              data-partial={b.partial}
              data-testid="trend-bar"
              aria-label={`${monthTitle(b.month)}: ${b.amount}${b.partial ? " (חודש לא גמור)" : ""}`}
            >
              <span className="trend-fill" style={{ height: `${Math.round(b.ratio * 100)}%` }} />
              <small>{b.label}</small>
            </Link>
          ))}
        </div>
        <p className="trend-legend">קו מקווקו: ממוצע לחודש · פסים: החודש הנוכחי, עוד לא נגמר</p>

        <div className="trend-detail" data-testid="trend-detail">
          <h3>{monthTitle(chosen.month)} · {chosen.amount}</h3>
          {chosen.top.length === 0 ? (
            <p>אין הוצאות בחודש הזה</p>
          ) : (
            <ul>
              {chosen.top.map((t) => (
                <li key={t.name}><span>{t.name}</span><strong>{t.amount}</strong></li>
              ))}
            </ul>
          )}
          <Link href={chosen.month === thisMonth ? "/expenses" : `/expenses?month=${chosen.month}`}>
            לכל ההוצאות של החודש ←
          </Link>
        </div>
      </section>

      {view.insight && <p className="trend-insight" data-testid="trend-insight">{view.insight}</p>}

      <section aria-labelledby="by-cat">
        <h2 id="by-cat" className="section-title">קטגוריות</h2>
        {view.categories.length === 0 ? (
          <div className="empty"><strong>אין הוצאות בתקופה הזאת</strong></div>
        ) : (
          <ul className="trend-cats">
            {view.categories.map((c) => (
              <li key={c.name} data-testid="trend-cat">
                <span className="cat-name">{c.name}</span>
                <svg className="spark" viewBox="0 0 60 20" aria-hidden="true">
                  <polyline points={c.sparkPoints} fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
                <span className="cat-amount">{c.total}</span>
                {c.chip ? (
                  <span className="trend-chip" data-up={c.chip.up}>{c.chip.text}</span>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
