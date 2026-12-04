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

type Props = { searchParams: Promise<{ period?: string }> };

export default async function MonitoringPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  if (!isAdmin(email, process.env.ADMIN_EMAILS)) redirect("/settings");
  const period = parsePeriod((await searchParams).period);
  const [server, cost] = await Promise.all([loadServerView(cloudMonitoring(), period), loadCostView(getDb())]);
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
    </main>
  );
}
