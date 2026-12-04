import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { listItems, shoppingGroups, shoppingLine, shoppingListText } from "@/lib/inventory";
import { loadRates } from "@/lib/inventory-usage";
import { CopyButton } from "../copy-button";

export default async function ShoppingPage() {
  await connection();
  const db = getDb();
  const settings = await loadSettings(db);
  const [items, rates] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays)]);
  const groups = shoppingGroups(items, rates, settings.soonDays);
  return (
    <main>
      <Link href="/inventory" className="back">→ מלאי</Link>
      <header className="room-header" data-paint="sage">
        <h1>רשימת קניות</h1>
      </header>
      {groups.length === 0 ? (
        <div className="empty">
          <strong>אין מה לקנות</strong>
          הכול במלאי.
        </div>
      ) : (
        <>
          <div data-testid="shopping-list">
            {groups.map((g) => (
              <section key={g.category} aria-labelledby={`cat-${g.category}`}>
                <h2 id={`cat-${g.category}`} className="section-title">{g.category}</h2>
                <ul className="inv-list">
                  {g.items.map((i) => <li key={i.id} className="inv-row">{shoppingLine(i)}</li>)}
                </ul>
              </section>
            ))}
          </div>
          <CopyButton text={shoppingListText(items, rates, settings.soonDays)} />
        </>
      )}
    </main>
  );
}
