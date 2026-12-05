import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadItemHistory } from "@/lib/settings-info";

export default async function ItemHistoryPage(props: PageProps<"/settings/items/[id]">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  await requireAdmin();
  const history = await loadItemHistory(getDb(), (await props.params).id);
  if (!history) notFound();
  return (
    <main>
      <BackLink href="/settings/learned" from={from} />
      <header className="room-header" data-paint="sky">
        <h1>{history.name}</h1>
        <p>היסטוריית שימושים</p>
      </header>
      {history.uses.length === 0 ? (
        <div className="empty">
          <strong>עוד אין שימושים</strong>
          כל לחיצה על ״−״ במלאי נרשמת כאן.
        </div>
      ) : (
        <ul className="learn-list" data-testid="history">
          {history.uses.map((u) => <li key={u.id} className="history-row">{u.text}</li>)}
        </ul>
      )}
    </main>
  );
}
