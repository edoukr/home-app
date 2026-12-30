import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { getDb } from "@/lib/db";
import { safeFrom, withFrom } from "@/lib/nav";
import { loadReceiptHistory } from "@/lib/receipt-history";

export const metadata = { title: "קבלות" };

/** Every receipt, photo or email, and what it did. Newest first. */
export default async function ReceiptsPage(props: PageProps<"/inventory/receipts">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const days = await loadReceiptHistory(getDb());
  return (
    <main>
      <BackLink href="/inventory" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>קבלות</h1>
      </header>
      {days.length === 0 ? (
        <div className="empty" data-testid="receipts-empty">
          <strong>עוד אין קבלות</strong>
          קבלה שמצלמים במסך הבית, או שמגיעה במייל, תופיע כאן עם מה שהיא עדכנה.
        </div>
      ) : (
        <div data-testid="receipts">
          {days.map((day) => (
            <section key={day.key} className="sync-day">
              <h2 className="sync-day-title">{day.label}</h2>
              <ul className="learn-list">
                {day.rows.map((r) => (
                  <li key={r.href}>
                    <Link href={withFrom(r.href, "/inventory/receipts")} className="learn-row" data-testid="receipt-row">
                      <span className="learn-main">
                        <strong>
                          {r.store}
                          {r.total && ` · ${r.total}`}
                        </strong>
                        <span>{r.summary}</span>
                        {r.money && <span>{r.money}</span>}
                        <small>
                          <span dir="ltr">{r.time}</span> · {r.kind}
                        </small>
                      </span>
                      <span className="manage-go" aria-hidden="true">←</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
