import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { FlashToast } from "../flash-toast";
import { billsView, loadBills } from "@/lib/bills";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { safeFrom, withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { riseupConfigured } from "@/lib/riseup";

export default async function BillsPage(props: PageProps<"/expenses/bills">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const flashRaw = (await cookies()).get(FLASH_COOKIE)?.value;
  const flash = parseFlash(flashRaw);
  const today = todayIso(new Date());
  const view = billsView(await loadBills(getDb(), today), today);

  return (
    <main className="month-screen">
      <BackLink href="/expenses" from={from} />
      <RoomBand room="office" paint="ochre" title="משרד" riseup={riseupConfigured()} />
      <RoomTabs room="office" current="bills" />
      <p className="manage-hint" data-testid="bills-title">{view.title}</p>
      {view.summary && <p className="manage-hint" data-testid="bills-summary">{view.summary}</p>}
      {view.rows.length === 0 ? (
        <div className="empty">
          <strong>עוד אין חשבונות</strong>
          חשבון נכנס לכאן כשיש הוצאה בקטגוריה ״חשבונות״ עם שם כמו חשמל, מים, ארנונה, ועד בית, גז או אינטרנט.
        </div>
      ) : (
        <ul className="expense-list" data-testid="bills-list">
          {view.rows.map((r) => {
            const body = (
              <>
                <span className="expense-main">
                  <strong>{r.name}</strong>
                  <small>{[r.last, r.change, r.usual].filter(Boolean).join(" · ")}</small>
                </span>
                <strong className="expense-amount">{r.amount}</strong>
              </>
            );
            return (
              <li key={r.id} data-testid="bill-row" data-status={r.status}>
                {r.expenseId ? (
                  <Link href={withFrom(`/expenses/${r.expenseId}`, "/expenses/bills")} className="expense-row">
                    {body}
                  </Link>
                ) : (
                  <div className="expense-row">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {flash && <FlashToast key={flashRaw} flash={flash} />}
    </main>
  );
}
