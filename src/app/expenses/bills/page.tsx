import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { FLASH_COOKIE, parseFlash } from "@/lib/expense-flash";
import { FlashToast } from "../flash-toast";
import { billsView, loadBills } from "@/lib/bills";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";

export const metadata = { title: "משרד · חשבונות" };

export default async function BillsPage() {
  await connection();
  const flashRaw = (await cookies()).get(FLASH_COOKIE)?.value;
  const flash = parseFlash(flashRaw);
  const today = todayIso(new Date());
  const view = billsView(await loadBills(getDb(), today), today);

  return (
    <main className="month-screen">
      <RoomBand room="office" paint="ochre" title="משרד" />
      <RoomTabs room="office" current="bills" />
      {view.rows.length === 0 ? (
        <div className="empty">
          <strong>עוד אין חשבונות</strong>        </div>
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
