import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { listPending, toInboxRow } from "@/lib/bank-inbox";
import { getDb } from "@/lib/db";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { riseupConfigured } from "@/lib/riseup";
import { approveAction, approveAllAction, ignoreAction } from "./actions";

export default async function InboxPage() {
  await connection();
  if (!riseupConfigured()) notFound();
  const today = todayIso(new Date());
  const rows = (await listPending(getDb())).map((tx) => toInboxRow(tx, today));

  return (
    <main>
      <BackLink href="/expenses" />
      <header className="room-header" data-paint="ochre">
        <h1>לאישור מהבנק</h1>
        <p>תנועות מהבנק ומהכרטיסים</p>
      </header>

      {rows.length === 0 ? (
        <div className="empty">
          <strong>אין מה לאשר</strong>
          תנועות חדשות יופיעו כאן אחרי הסנכרון.
        </div>
      ) : (
        <>
          <form action={approveAllAction}>
            <button type="submit" className="button">אשר הכול ({rows.length})</button>
          </form>
          <ul className="inbox-list" data-testid="inbox">
            {rows.map((r) => (
              <li key={r.id} id={`tx-${r.id}`} className="inbox-row">
                {/* React escapes all text here: the names come from the bank. */}
                <div className="inbox-head">
                  <strong className="inbox-business">{r.business}</strong>
                  <strong className="expense-amount">{r.amount}</strong>
                </div>
                <small className="inbox-meta">
                  {r.date}
                  {r.installment && ` · ${r.installment}`}
                  {r.duplicate && " · כנראה כבר נרשם"}
                </small>
                <form action={approveAction} className="inbox-actions">
                  <input type="hidden" name="id" value={r.id} />
                  <select name="category" defaultValue={r.category} aria-label={`קטגוריה: ${r.business}`}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <button type="submit" className="button" aria-label={`אישור: ${r.business}`}>אישור</button>
                  <button type="submit" formAction={ignoreAction} className="button button-quiet" aria-label={`התעלם: ${r.business}`}>
                    התעלם
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
