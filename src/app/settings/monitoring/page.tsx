import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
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
import { todayIso } from "@/lib/expenses";
import { dayHeading } from "@/lib/sync-history";
import { loadUsageView } from "@/lib/usage";

type Props = { searchParams: Promise<{ period?: string }> };

export default async function MonitoringPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  if (!isAdmin(email, process.env.ADMIN_EMAILS)) redirect("/settings");
  const period = parsePeriod((await searchParams).period);
  const [server, cost, usage] = await Promise.all([
    loadServerView(cloudMonitoring(), period),
    loadCostView(getDb()),
    loadUsageView(getDb(), period),
  ]);
  const today = todayIso(new Date());
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>ניטור</h1>
      </header>

      <nav className="sync-chips" aria-label="תקופה" data-testid="periods">
        {PERIODS.map((p) => (
          <Link key={p} href={`/settings/monitoring?period=${p}`} className="sync-chip" aria-current={p === period ? "page" : undefined}>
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
        <p className="mon-note">קניות ומלאי: עוד לא נשמר מי סימן ומתי, ולכן אין נתון.</p>

        <h3>סנכרונים</h3>
        <ul className="mon-list" data-testid="usage-syncs">
          {usage.syncs.map((s) => (
            <li key={s.key} data-failed={s.failures > 0}>
              <span>{s.label}: {s.runs} ריצות, {s.failures} כשלים</span>
              <small>הצלחה אחרונה: {s.lastSuccess}</small>
            </li>
          ))}
        </ul>
        <Link href="/settings/syncs" className="text-button">לכל הריצות ←</Link>

        <h3>קריאות ל-Vertex (Gemini): {usage.vertex.total}</h3>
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
    </main>
  );
}
