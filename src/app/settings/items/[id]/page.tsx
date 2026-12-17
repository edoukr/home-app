import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import Link from "next/link";
import { safeFrom, withFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadItemHistory } from "@/lib/settings-info";

export default async function ItemHistoryPage(props: PageProps<"/settings/items/[id]">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  await requireAdmin();
  const { id } = await props.params;
  const history = await loadItemHistory(getDb(), id);
  if (!history) notFound();
  return (
    <main>
      <BackLink href="/settings/learned" from={from} />
      <header className="room-header" data-paint="sky">
        <h1>{history.name}</h1>
        <p>היסטוריית שימושים</p>
      </header>
      <Link href={withFrom(`/inventory/${id}`, `/settings/items/${id}`)} className="manage-row">
        <span className="manage-main"><strong>לפריט במלאי</strong></span>
        <span className="manage-go" aria-hidden="true">←</span>
      </Link>
      {history.uses.length === 0 ? (
        <div className="empty">
          <strong>עוד אין שימושים</strong>
          כל ״נגמר״ או ״−״ במלאי נרשם כאן.
        </div>
      ) : (
        <ul className="learn-list" data-testid="history">
          {history.uses.map((u) => <li key={u.id} className="history-row">{u.text}</li>)}
        </ul>
      )}
    </main>
  );
}
