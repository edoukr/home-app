import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import {
  PERIODS,
  PERIOD_NAMES,
  cloudMonitoring,
  loadCostView,
  loadServerView,
  parsePeriod,
  sparkPoints,
} from "@/lib/monitoring";
import { versionText } from "@/lib/settings-info";
import { loadLabelNames, loadWebView } from "@/lib/web-metrics";
import { loadUsageSummary } from "@/lib/usage-events";
import { durationText, loadMeasures, percentText } from "@/lib/measures";
import { todayIso } from "@/lib/expenses";
import { dayHeading } from "@/lib/sync-history";
import { failuresText, loadUsageView, runsText } from "@/lib/usage";

type Props = { searchParams: Promise<{ period?: string }> };

export default async function MonitoringPage({ searchParams }: Props) {
  await connection();
  await requireAdmin();
  const period = parsePeriod((await searchParams).period);
  const [server, cost, usage, web, appUsage, measures, nameOf] = await Promise.all([
    loadServerView(cloudMonitoring(), period),
    loadCostView(getDb()),
    loadUsageView(getDb(), period),
    loadWebView(getDb()),
    loadUsageSummary(getDb(), period),
    loadMeasures(getDb()),
    loadLabelNames(getDb()),
  ]);
  const today = todayIso(new Date());
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>ניטור</h1>
      </header>

      <p className="manage-version" data-testid="version">גרסה: <small dir="ltr">{versionText()}</small></p>

      <nav className="sync-chips" aria-label="תקופה" data-testid="periods">
        {PERIODS.map((p) => (
          <Link replace key={p} href={`/settings/monitoring?period=${p}`} className="sync-chip" aria-current={p === period ? "page" : undefined}>
            {PERIOD_NAMES[p]}
          </Link>
        ))}
      </nav>

      <h2 className="section-title">שרת</h2>
      {server.status === "ok" ? (
        <ul className="mon-tiles" data-testid="server-tiles">
          {server.tiles.map((t) => (
            <li key={t.key} className="mon-tile" data-failed={t.bad} data-testid={`tile-${t.key}`}>
              <span>{t.label}</span>
              <strong>{t.value}</strong>
              <svg className="mon-spark" viewBox="0 0 120 32" role="img" aria-label={`גרף: ${t.label}`} preserveAspectRatio="none">
                <polyline points={sparkPoints(t.series)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty" data-testid="server-empty">
          <strong>{server.status === "no-access" ? "אין גישה למדדים עדיין" : "לא הצלחנו לקרוא את המדדים"}</strong>
          {server.status === "no-access" ? "זה יעבוד אחרי שההרשאה תופעל." : "נסו לרענן עוד רגע."}
        </div>
      )}

      <h2 className="section-title">שימוש</h2>
      <section className="mon-usage" data-testid="usage">
        <h3>הוצאות שנוספו: {usage.expenseTotal}</h3>
        {usage.expenseTotal === 0 ? (
          <p className="mon-note">לא נוספו הוצאות בתקופה</p>
        ) : (
          <>
            <ul className="mon-list" data-testid="usage-sources">
              {usage.bySource.map((c) => (
                <li key={c.key}><span>{c.label}</span><strong>{c.count}</strong></li>
              ))}
            </ul>
            <ul className="mon-list" data-testid="usage-people">
              {usage.byPerson.map((c) => (
                <li key={c.key}><span>{c.label}</span><strong>{c.count}</strong></li>
              ))}
            </ul>
          </>
        )}

        <h3>סנכרונים</h3>
        <ul className="mon-list" data-testid="usage-syncs">
          {usage.syncs.map((s) => (
            <li key={s.key} data-failed={s.failures > 0}>
              <span>{s.label}: {runsText(s.runs)}, {failuresText(s.failures)}</span>
              <small>הצלחה אחרונה: {s.lastSuccess}</small>
            </li>
          ))}
        </ul>
        <Link href="/settings/syncs" className="text-button">לכל הריצות ←</Link>

        <h3>קריאות <bdi>Gemini</bdi>: {usage.vertex.total}</h3>
        <ul className="mon-list" data-testid="usage-vertex">
          {usage.vertex.days.map((d) => (
            <li key={d.day}><span>{dayHeading(d.day, today)}</span><strong>{d.count}</strong></li>
          ))}
        </ul>

        <h3>נפתח לאחרונה</h3>
        <ul className="mon-list" data-testid="usage-people-seen">
          {usage.people.map((p) => (
            <li key={p.key}><span>{p.label}</span><small>{p.text}</small></li>
          ))}
        </ul>
      </section>

      <h2 className="section-title">ארבעת המדדים</h2>
      <section className="mon-usage" data-testid="measures">
        {measures.map((w) => (
          <div key={w.start} data-testid="measure-week" data-week={w.start}>
            <h3>{w.label}</h3>
            <ul className="mon-list">
              <li data-testid="measure-opens">
                <span>פתיחות לאדם</span>
                <strong>{w.opens.length ? w.opens.map((o) => `${nameOf(o.user)}: ${o.count}`).join(" · ") : "—"}</strong>
              </li>
              <li data-testid="measure-typed">
                <span>הוצאות בלי הקלדה ({w.expenses.auto} מתוך {w.expenses.total})</span>
                <strong>{percentText(w.expenses.percent)}</strong>
              </li>
              <li data-testid="measure-time">
                <span>זמן עד שנוסף משהו ({w.adds.count} הוספות, חציון)</span>
                <strong>{durationText(w.adds.medianMs)}</strong>
              </li>
              <li data-testid="measure-surprises">
                <span>״נגמר״ על משהו שלא היה ברשימה</span>
                <strong>{w.surprises}</strong>
              </li>
            </ul>
          </div>
        ))}
        <p className="mon-note">פתיחה = טעינת האפליקציה. זמן = מפתיחת מסך ההוספה עד שמירה.</p>
      </section>

      <h2 className="section-title">עלות</h2>
      {cost.status === "ok" ? (
        <div className="mon-cost" data-testid="cost" data-failed={cost.over}>
          <strong>{cost.text}</strong>
          <div className="mon-bar" role="progressbar" aria-label="הוצאה החודש מהתקציב" aria-valuemin={0} aria-valuemax={100} aria-valuenow={cost.percent}>
            <span style={{ inlineSize: `${cost.percent}%` }} />
          </div>
          {cost.updated && <small>{cost.updated}</small>}
        </div>
      ) : (
        <div className="empty" data-testid="cost-empty">
          <strong>אין נתוני עלות</strong>
          {cost.text}
        </div>
      )}

      <h2 className="section-title">מהירות באפליקציה</h2>
      {web.speed.length > 0 ? (
        <ul className="mon-list" data-testid="web-speed">
          {web.speed.map((s) => (
            <li key={s.page} className="mon-row" data-rating={s.rating} data-testid="speed-row">
              <bdi className="mon-page">{s.page}</bdi>
              <strong>{s.text}</strong>
              <span className="mon-badge">{s.ratingText}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty" data-testid="speed-empty">
          <strong>עוד אין מדידות</strong>
          המדידות מתחילות כשגולשים באפליקציה.
        </div>
      )}

      <h2 className="section-title">שגיאות בדפדפן</h2>
      {web.errors.length > 0 ? (
        <ul className="mon-list" data-testid="web-errors">
          {web.errors.map((e) => (
            <li key={e.id} className="mon-row mon-error" data-testid="error-row">
              <strong dir="auto">{e.message}</strong>
              <span><bdi>{e.page}</bdi> · {e.time} · {nameOf(e.user)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty" data-testid="errors-empty">
          <strong>אין שגיאות</strong>
          כשמשהו ישתבש בדפדפן, זה יופיע כאן.
        </div>
      )}

      <h2 className="section-title">שימוש באפליקציה</h2>
      <section className="mon-usage" data-testid="app-usage">
        {appUsage.people.length > 0 ? (
          appUsage.people.map((p) => (
            <div key={p.user} data-testid="person-usage" data-user={p.user}>
              <h3>{nameOf(p.user)}</h3>
              <p className="mon-note" data-testid="person-counts">
                {p.views} צפיות · {p.taps} לחיצות · {p.backs} חזרות אחורה
              </p>
              <ul className="mon-list" data-testid="person-pages">
                {p.topPages.map((x) => (
                  <li key={x.page}><bdi className="mon-page">{x.page}</bdi><strong>{x.count}</strong></li>
                ))}
              </ul>
              {p.flows.length > 0 && (
                <ul className="mon-list" data-testid="person-flows">
                  {p.flows.map((f) => (
                    <li key={`${f.from}>${f.to}`}>
                      <span><bdi>{f.from}</bdi> ← <bdi>{f.to}</bdi></span>
                      <strong>{f.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        ) : (
          <div className="empty" data-testid="app-usage-empty">
            <strong>עוד אין נתוני שימוש</strong>
            הנתונים מתחילים להצטבר כשגולשים באפליקציה.
          </div>
        )}

        <h3>חזרה אחורה</h3>
        {appUsage.quickBacks.length > 0 ? (
          <ul className="mon-list" data-testid="quick-backs">
            {appUsage.quickBacks.map((x) => (
              <li key={x.page}><bdi className="mon-page">{x.page}</bdi><strong>{x.count}</strong></li>
            ))}
          </ul>
        ) : (
          <p className="mon-note">אף אחד לא יצא מדף בחזרה תוך 5 שניות</p>
        )}
      </section>
    </main>
  );
}
