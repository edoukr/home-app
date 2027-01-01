"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { categoryHref, monthTitle, parseMonth } from "@/lib/expense-month";
import { PERIODS, PERIOD_LABELS, parsePeriod, trendsFor, type Period, type TrendExpense } from "@/lib/expense-trends";

/**
 * The trends screen. The server loads 24 months once; switching period or month happens here,
 * with no request. The URL is kept in sync so a link opens the same view.
 */
export function TrendsView(props: {
  expenses: TrendExpense[];
  today: string;
}) {
  // The URL is the state. Next keeps useSearchParams in sync with history.replaceState, and on
  // back it holds the URL the user left, not the props of the first render.
  const params = useSearchParams();
  const period = parsePeriod(params.get("period") ?? undefined);
  const selected = parseMonth(params.get("sel") ?? undefined);
  const view = useMemo(
    () => trendsFor(props.expenses, period, props.today, selected),
    [props.expenses, period, props.today, selected],
  );
  const chosen = view.bars.find((b) => b.selected)!;
  const thisMonth = props.today.slice(0, 7);

  function go(nextPeriod: Period, nextSelected: string | undefined) {
    const query = `?period=${nextPeriod}${nextSelected ? `&sel=${nextSelected}` : ""}`;
    window.history.replaceState(null, "", `/expenses/trends${query}`);
  }

  const periodChips = (
    <nav className="period-switch" aria-label="תקופה">
      {PERIODS.map((p) => (
        <button
          type="button"
          key={p}
          onClick={() => go(p, undefined)}
          aria-current={p === period ? "page" : undefined}
          className="period-chip"
        >
          {PERIOD_LABELS[p]}
        </button>
      ))}
    </nav>
  );

  // Nothing to chart: one message and one action.
  if (view.empty) {
    return (
      <>
        {periodChips}
        <div className="empty" data-testid="trend-empty">
          <strong>אין עדיין הוצאות לתקופה הזאת</strong>
          <Link href="/expenses/new" className="button">+ הוספת הוצאה</Link>
        </div>
      </>
    );
  }

  const stats = (
    <section
      className="trend-stats"
      aria-label="סיכום"
      style={{ gridTemplateColumns: `repeat(${view.versus ? 3 : 2}, 1fr)` }}
    >
      <div>
        <strong data-testid="trend-total">{view.total}</strong>
        <small>סך הכול</small>
      </div>
      <div>
        <strong data-testid="trend-average">{view.average}</strong>
        <small>ממוצע לחודש</small>
      </div>
      {view.versus && (
        <div>
          <strong data-testid="trend-versus" data-up={view.versus.up}>
            {view.versus.text.split(" ")[0]}
          </strong>
          <small>{view.versus.text.split(" ").slice(1).join(" ")}</small>
        </div>
      )}
    </section>
  );

  return (
    <>
      {periodChips}
      {stats}

      <section aria-labelledby="by-month">
        <h2 id="by-month" className="section-title">לפי חודש</h2>
        <div className="trend-chart" dir="ltr">
          {view.comparable && (
            <span
              className="trend-avg-line"
              style={{ "--ratio": Math.min(1, Math.max(0, view.averageRatio)) } as CSSProperties}
              aria-hidden="true"
            />
          )}
          {view.bars.map((b) => (
            <button
              type="button"
              key={b.month}
              onClick={() => go(period, b.month)}
              className="trend-bar"
              data-selected={b.selected}
              data-partial={b.partial}
              data-testid="trend-bar"
              aria-label={`${monthTitle(b.month)}: ${b.amount}${b.partial ? " (חודש לא גמור)" : ""}`}
            >
              <span className="trend-fill" style={{ height: `${Math.round(b.ratio * 100)}%` }} />
              <small>{b.label}</small>
            </button>
          ))}
        </div>

        <div className="trend-detail" data-testid="trend-detail">
          <div className="trend-detail-head">
            <h3>{monthTitle(chosen.month)} · {chosen.amount}</h3>
            <Link href={chosen.month === thisMonth ? "/expenses" : `/expenses?month=${chosen.month}`}>
              לכל ההוצאות של החודש ←
            </Link>
          </div>
          {chosen.top.length === 0 ? (
            <p>אין הוצאות בחודש הזה</p>
          ) : (
            <ul>
              {chosen.top.map((t) => (
                <li key={t.name}><span>{t.name}</span><strong>{t.amount}</strong></li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {view.insight && <p className="trend-insight" data-testid="trend-insight">{view.insight}</p>}

      <section aria-labelledby="by-cat">
        <h2 id="by-cat" className="section-title">קטגוריות</h2>
        <ul className="trend-cats">
          {view.categories.map((c) => (
            <li key={c.name} data-testid="trend-cat">
              <Link
                href={categoryHref(chosen.month, c.name, thisMonth)}
                className="trend-cat-link"
                aria-label={`${c.name}, ${c.total}`}
              >
              <span className="cat-name">{c.name}</span>
              <svg className="spark" viewBox="0 0 60 20" aria-hidden="true">
                <polyline points={c.sparkPoints} fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span className="cat-amount">{c.total}</span>
              {c.chip ? (
                <span className="trend-chip" data-up={c.chip.up}>
                  {c.chip.month} <bdi dir="ltr">{c.chip.text}</bdi>
                </span>
              ) : (
                <span />
              )}
              <span className="cat-go" aria-hidden="true">←</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
