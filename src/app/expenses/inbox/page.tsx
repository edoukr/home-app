import { BackLink } from "@/app/back-link";
import { auth } from "@/auth";
import { firstName, loadOtherUsers, type Payer } from "@/lib/users";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { defaultPayer, groupByDay, loadAccountPayers, listPending, toInboxRow } from "@/lib/bank-inbox";
import { knownChoice, loadBusinessChoices } from "@/lib/bank-business";
import { getDb } from "@/lib/db";
import { CATEGORIES, todayIso } from "@/lib/expenses";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { riseupConfigured } from "@/lib/riseup";
import { FlashToast } from "../flash-toast";
import { approveAction, approveAllAction, approveKnownAction, ignoreAction } from "./actions";

export default async function InboxPage() {
  await connection();
  if (!riseupConfigured()) notFound();
  const today = todayIso(new Date());
  const session = await auth();
  const me = session?.user?.email ?? "";
  const payers: Payer[] = me
    ? [{ email: me, name: firstName(session?.user?.name, me) }, ...(await loadOtherUsers(getDb(), me))]
    : [];
  const remembered = await loadAccountPayers(getDb());
  const known = payers.map((p) => p.email);
  const choices = await loadBusinessChoices(getDb());
  const choiceOf = (key: string) => knownChoice(key, choices, known);
  const rows = (await listPending(getDb())).map((tx) => toInboxRow(tx, today));

  const flashRaw = (await cookies()).get(FLASH_COOKIE)?.value;
  const flash = parseFlash(flashRaw);
  const knownCount = rows.filter((r) => choiceOf(r.businessKey)).length;

  return (
    <main>
      <BackLink href="/expenses" />
      <header className="room-header" data-paint="ochre">
        <h1>לאישור מהבנק</h1>
      </header>

      {rows.length === 0 ? (
        <div className="empty">
          <strong>אין מה לאשר</strong>
          תנועות חדשות יופיעו כאן אחרי הסנכרון.
        </div>
      ) : (
        <>
          <div data-testid="inbox">
            {groupByDay(rows).map((day) => (
              <section key={day.date}>
                <h2 className="inbox-day">{day.date}</h2>
                <ul className="inbox-list">
                  {day.rows.map((r) => (
                    <li key={r.id} id={`tx-${r.id}`} className="inbox-row">
                      {/* React escapes all text here: the names come from the bank. */}
                      <form action={approveAction} className="inbox-line">
                        <input type="hidden" name="id" value={r.id} />
                        <div className="inbox-text">
                          <div className="inbox-head">
                            <strong className="inbox-business" title={r.business}>{r.business}</strong>
                            <strong className="expense-amount">{r.amount}</strong>
                          </div>
                          <div className="inbox-meta">
                            <select name="category" key={choiceOf(r.businessKey)?.category ?? r.category} defaultValue={choiceOf(r.businessKey)?.category ?? r.category} className="inbox-chip" aria-label={`קטגוריה: ${r.business}`}>
                              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                            {payers.length > 1 && (
                              <select
                                key={choiceOf(r.businessKey)?.paidBy ?? defaultPayer(r.account, remembered, known, me)}
                                name="paidBy"
                                defaultValue={choiceOf(r.businessKey)?.paidBy ?? defaultPayer(r.account, remembered, known, me)}
                                className="inbox-chip" aria-label={`מי שילם: ${r.business}`}>
                                {payers.map((p) => (
                                  <option key={p.email} value={p.email}>{p.email === me ? "אני" : p.name}</option>
                                ))}
                              </select>
                            )}
                            {choiceOf(r.businessKey) && <small>מוכר מהפעם הקודמת</small>}
                            {r.installment &&<small>{r.installment}</small>}
                            {r.duplicate && <small>כנראה כבר נרשם</small>}
                          </div>
                        </div>
                        <button type="submit" className="button inbox-approve" aria-label={`אישור: ${r.business}`}>אישור</button>
                        <details className="inbox-more">
                          <summary aria-label={`עוד: ${r.business}`}>⋯</summary>
                          <button type="submit" formAction={ignoreAction} className="button button-quiet" aria-label={`התעלם: ${r.business}`}>
                            התעלם
                          </button>
                        </details>
                      </form>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="shop-finish" data-testid="inbox-actions">
            {knownCount > 0 && (
              <form action={approveAllAction}>
                <button type="submit" className="button button-quiet">אישור הכול ({rows.length})</button>
              </form>
            )}
            <form action={knownCount > 0 ? approveKnownAction : approveAllAction}>
              <button type="submit" className="button">
                {knownCount > 0 ? `אישור כל המוכרים (${knownCount})` : `אישור הכול (${rows.length})`}
              </button>
            </form>
          </div>
        </>
      )}
      {flash && <FlashToast key={flashRaw} flash={flash} />}
    </main>
  );
}
