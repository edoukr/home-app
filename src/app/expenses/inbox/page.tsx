import { BackLink } from "@/app/back-link";
import { auth } from "@/auth";
import { firstName, loadOtherUsers, type Payer } from "@/lib/users";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { defaultPayer, groupByDay, loadAccountPayers, listPending, toInboxRow } from "@/lib/bank-inbox";
import { knownChoice, loadBusinessChoices } from "@/lib/bank-business";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { riseupConfigured } from "@/lib/riseup";
import { FlashToast } from "../flash-toast";
import { listOrphanReceipts, photoNotesByTransaction } from "@/lib/receipt-history";
import { OrphanButtons } from "@/app/inventory/receipts/orphan-buttons";
import Link from "next/link";
import { InboxList } from "./inbox-list";

export const metadata = { title: "לאישור מהבנק" };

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
  const [pending, notes, orphans] = await Promise.all([listPending(getDb()), photoNotesByTransaction(getDb()), listOrphanReceipts(getDb())]);
  const rows = pending.map((tx) => ({ ...toInboxRow(tx, today), receipt: notes.get(tx.id) ?? "" }));

  const flashRaw = (await cookies()).get(FLASH_COOKIE)?.value;
  const flash = parseFlash(flashRaw);
  const knownCount = rows.filter((r) => !r.duplicate && choiceOf(r.businessKey)).length;
  const readyCount = rows.filter((r) => !r.duplicate).length;

  return (
    <main>
      <BackLink href="/expenses" />
      <header className="room-header" data-paint="ochre">
        <h1>לאישור מהבנק</h1>
      </header>

      {orphans.length > 0 && (
        <section className="orphans" id="receipts" aria-label="קבלות בלי חיוב מהבנק" data-testid="orphans">
          <h2 className="inbox-day">קבלות בלי חיוב מהבנק</h2>
          <ul className="inbox-list">
            {orphans.map((o) => (
              <li key={o.id} className="inbox-row" data-testid="orphan-row">
                <div className="inbox-head">
                  <Link href={o.href} className="inbox-business">{o.store}</Link>
                  <strong className="expense-amount">{o.total}</strong>
                </div>
                <small>{o.date} · לא הגיע חיוב מהבנק תוך שבוע</small>
                <OrphanButtons id={o.id} total={o.total} store={o.store} back="/expenses/inbox" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {rows.length === 0 ? (
        <div className="empty">
          <strong>אין מה לאשר</strong>
          תנועות חדשות יופיעו כאן אחרי הסנכרון.
        </div>
      ) : (
        <InboxList
          days={groupByDay(rows).map((day) => ({
            date: day.date,
            rows: day.rows.map((r) => {
              const choice = choiceOf(r.businessKey);
              return {
                ...r,
                startCategory: choice?.category ?? r.category,
                startPayer: choice?.paidBy ?? defaultPayer(r.account, remembered, known, me),
                known: Boolean(choice),
              };
            }),
          }))}
          payers={payers.map((p) => ({ email: p.email, label: p.email === me ? "אני" : p.name }))}
          knownCount={knownCount}
          readyCount={readyCount}
        />
      )}
      {flash && <FlashToast key={flashRaw} flash={flash} />}
    </main>
  );
}
