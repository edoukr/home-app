import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { listAccountRows } from "@/lib/bank-inbox";
import { getDb } from "@/lib/db";
import { loadRiseupView } from "@/lib/riseup-run";
import { CardOwnersForm } from "../card-owners-form";
import { RiseupAccountForm } from "../riseup-account-form";
import { SyncButton } from "../sync-button";

export const metadata = { title: "רייזאפ" };

export default async function RiseupPage() {
  await connection();
  await requireAdmin();
  const riseup = await loadRiseupView(getDb());
  const cards = await listAccountRows(getDb());
  return (
    <main>
      <BackLink href="/me" />
      <header className="room-header" data-paint="sky">
        <h1>רייזאפ</h1>
      </header>

      {riseup.configured ? (
        <>
          <p className="sync-status" data-testid="riseup-status" data-expired={riseup.expired}>
            {riseup.statusText}
            {riseup.lastOk && <small data-testid="riseup-last-ok" style={{ display: "block" }}>{riseup.lastOk}</small>}
          </p>
          <SyncButton />
          <RiseupAccountForm owner={riseup.owner} people={riseup.people} />
          {cards.length > 0 && <CardOwnersForm rows={cards} people={riseup.people} />}
          {riseup.expired && (
            <p><small>מחליפים את הטוקן בהגדרות של השרת, ואז לוחצים &quot;עדכן עכשיו&quot;.</small></p>
          )}
        </>
      ) : (
        <div className="empty">
          <strong>רייזאפ לא מוגדר</strong>
          עוד אין טוקן לחיבור.
        </div>
      )}
    </main>
  );
}
