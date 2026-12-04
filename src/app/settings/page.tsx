import { BackLink } from "@/app/back-link";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettingsPage, type LearnedRow } from "@/lib/settings-info";
import { loadRiseupView } from "@/lib/riseup-run";
import { RiseupAccountForm } from "./riseup-account-form";
import { SettingsForm } from "./settings-form";
import { SyncButton } from "./sync-button";

function Row({ row }: { row: LearnedRow }) {
  return (
    <li>
      <Link href={withFrom(`/settings/items/${row.id}`, "/settings")} className="learn-row">
        <strong>{row.name}</strong>
        <span>{row.rate}</span>
        {row.daysLeft && <span>{row.daysLeft}</span>}
        <small>
          {row.lastUse ? `שימוש אחרון: ${row.lastUse} · ` : ""}
          {row.uses} שימושים
        </small>
      </Link>
    </li>
  );
}

export default async function SettingsPage() {
  await connection();
  const { settings, learned, info } = await loadSettingsPage(getDb());
  const c = info.counts;
  const riseup = await loadRiseupView(getDb());
  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sky">
        <h1>ניהול</h1>
        <p>מה האפליקציה למדה, והגדרות</p>
      </header>

      <h2 className="section-title">מה האפליקציה למדה (מלאי)</h2>
      {learned.known.length + learned.learning.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          הוסיפו פריטים במלאי.
        </div>
      ) : (
        <>
          {learned.known.length > 0 && (
            <details className="learn-group">
              <summary>יודעים כמה מהר נגמר ({learned.known.length})</summary>
              <ul className="learn-list" data-testid="learned">
                {learned.known.map((r) => <Row key={r.id} row={r} />)}
              </ul>
            </details>
          )}
          {learned.learning.length > 0 && (
            <details className="learn-group">
              <summary>עוד לומדים ({learned.learning.length})</summary>
            <ul className="learn-list" data-testid="learning">
              {learned.learning.map((r) => (
                <li key={r.id}>
                  <Link href={withFrom(`/settings/items/${r.id}`, "/settings")} className="learn-row">
                    <strong>{r.name}</strong>
                    <span>{r.rate}</span>
                    {r.lastUse && <small>שימוש אחרון: {r.lastUse}</small>}
                  </Link>
                </li>
              ))}
            </ul>
            </details>
          )}
        </>
      )}

      <h2 className="section-title">הגדרות</h2>
      <SettingsForm soonDays={settings.soonDays} windowDays={settings.windowDays} />
      <p>
        <Link href={withFrom("/settings/stores", "/settings")} className="button button-quiet">מקומות קנייה</Link>
      </p>
      <p>
        <Link href={withFrom("/expenses/budgets", "/settings")} className="button button-quiet">תקציבים חודשיים</Link>
      </p>

      <p>
        <Link href="/settings/syncs" className="button button-quiet">סנכרונים</Link>
      </p>
      <p>
        <Link href="/settings/gmail" className="button button-quiet">חיבור Gmail</Link>
      </p>

      {riseup.configured && (
        <>
          <h2 className="section-title">ריסאפ</h2>
          <p className="sync-status" data-testid="riseup-status" data-expired={riseup.expired}>
            {riseup.statusText}
            {riseup.lastSync && ` · סנכרון אחרון: ${riseup.lastSync}`}
          </p>
          <SyncButton />
          <RiseupAccountForm account={riseup.account} />
        </>
      )}

      <h2 className="section-title">מידע</h2>
      <dl className="info-list" data-testid="info">
        <dt>הוצאות החודש</dt><dd>{c.monthExpenses}</dd>
        <dt>הוצאות בסך הכול</dt><dd>{c.totalExpenses}</dd>
        <dt>פריטים במלאי</dt><dd>{c.items}</dd>
        <dt>פריטים לקנות</dt><dd>{c.toBuy}</dd>
        <dt>פרויקטים</dt><dd>{c.projects}</dd>
        <dt>גרסה</dt><dd dir="ltr">{info.version}</dd>
      </dl>
    </main>
  );
}
