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
import { InboxList } from "./inbox-list";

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
        />
      )}
      {flash && <FlashToast key={flashRaw} flash={flash} />}
    </main>
  );
}
