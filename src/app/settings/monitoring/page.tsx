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
import { loadWebView } from "@/lib/web-metrics";

type Props = { searchParams: Promise<{ period?: string }> };

export default async function MonitoringPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  if (!isAdmin(email, process.env.ADMIN_EMAILS)) redirect("/settings");
  const period = parsePeriod((await searchParams).period);
  const [server, cost, web] = await Promise.all([loadServerView(cloudMonitoring(), period), loadCostView(getDb()), loadWebView(getDb())]);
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
              <span><bdi>{e.page}</bdi> · {e.time} · {e.user}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty" data-testid="errors-empty">
          <strong>אין שגיאות</strong>
          כשמשהו ישתבש בדפדפן, זה יופיע כאן.
        </div>
      )}
    </main>
  );
}
