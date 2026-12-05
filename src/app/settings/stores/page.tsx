import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listStores, storeLine, storeTags } from "@/lib/stores";

export default async function StoresPage() {
  await connection();
  await requireAdmin();
  const stores = await listStores(getDb());
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>מקומות קנייה</h1>
        <p>איפה קונים מה</p>
      </header>

      <p>
        <Link href="/settings/stores/new" className="button">מקום קנייה חדש</Link>
      </p>

      {stores.length === 0 ? (
        <div className="empty">
          <strong>עוד אין מקומות קנייה</strong>
          הוסיפו את המקומות שבהם קונים.
        </div>
      ) : (
        <ul className="manage-list" data-testid="stores">
          {stores.map((s) => (
            <li key={s.id}>
              <Link href={`/settings/stores/${s.id}`} className="manage-row store-row">
                <span className="store-main">
                  <span className="store-name">
                    <strong>{s.name}</strong>
                    {storeTags(s).map((t) => <small key={t} className="store-tag">{t}</small>)}
                  </span>
                  <small className="store-line">{storeLine(s)}</small>
                </span>
                <span className="manage-go" aria-hidden="true">←</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
