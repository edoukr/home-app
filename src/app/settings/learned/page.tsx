import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { loadSettingsPage, type LearnedRow } from "@/lib/settings-info";

/** In the "still learning" group the title already says so: no middle line. */
function Row({ row, learning = false }: { row: LearnedRow; learning?: boolean }) {
  return (
    <li>
      <Link href={withFrom(`/settings/items/${row.id}`, "/settings/learned")} className="learn-row">
        <strong>{row.name}</strong>
        {!learning && <span>{row.rate}</span>}
        {row.daysLeft && <span>{row.daysLeft}</span>}
        <small>{row.usage}</small>
      </Link>
    </li>
  );
}

export default async function LearnedPage() {
  await connection();
  const { learned } = await loadSettingsPage(getDb());
  // One group alone opens at once, so the page never looks empty.
  const onlyOne = (learned.known.length > 0) !== (learned.learning.length > 0);
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>מה האפליקציה למדה</h1>
        <p>כמה מהר נגמרים הפריטים במלאי</p>
      </header>

      {learned.known.length + learned.learning.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          הוסיפו פריטים במלאי.
        </div>
      ) : (
        <>
          {learned.known.length > 0 && (
            <details className="learn-group" open={onlyOne}>
              <summary>יודעים כמה מהר נגמר ({learned.known.length})</summary>
              <ul className="learn-list" data-testid="learned">
                {learned.known.map((r) => <Row key={r.id} row={r} />)}
              </ul>
            </details>
          )}
          {learned.learning.length > 0 && (
            <details className="learn-group" open={onlyOne}>
              <summary>עוד לומדים ({learned.learning.length})</summary>
              <ul className="learn-list" data-testid="learning">
                {learned.learning.map((r) => <Row key={r.id} row={r} learning />)}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
