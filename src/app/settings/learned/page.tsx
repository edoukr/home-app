import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { loadSettingsPage, type LearnedRow } from "@/lib/settings-info";

export const metadata = { title: "מה האפליקציה למדה" };

function Row({ row }: { row: LearnedRow }) {
  return (
    <li>
      <Link href={withFrom(`/settings/items/${row.id}`, "/settings/learned")} className="learn-row">
        <span className="learn-main">
          <strong>{row.name}</strong>
          {row.rate && <span>{row.rate}</span>}
          {row.daysLeft && <span>{row.daysLeft}</span>}
          <small>{row.usage}</small>
        </span>
        <span className="manage-go" aria-hidden="true">←</span>
      </Link>
    </li>
  );
}

export default async function LearnedPage() {
  await connection();
  await requireAdmin();
  const { learned } = await loadSettingsPage(getDb());
  // The known group is always open. Only "still learning" folds, and only when there is something above it.
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>מה האפליקציה למדה</h1>
      </header>

      {learned.known.length + learned.learning.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          <Link href={withFrom("/inventory/new", "/settings/learned")}>להוספת פריט ←</Link>
        </div>
      ) : (
        <>
          {learned.known.length > 0 && (
            <details className="learn-group" open>
              <summary>יודעים כמה מהר נגמר ({learned.known.length})</summary>
              <ul className="learn-list" data-testid="learned">
                {learned.known.map((r) => <Row key={r.id} row={r} />)}
              </ul>
            </details>
          )}
          {learned.learning.length > 0 && (
            <details className="learn-group" open={learned.known.length === 0}>
              <summary>עוד לומדים ({learned.learning.length})</summary>
              <ul className="learn-list" data-testid="learning">
                {learned.learning.map((r) => <Row key={r.id} row={r} />)}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
