import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listItems, type Item, shoppingGroups, shoppingLine, shoppingListText } from "@/lib/inventory";
import { listStores, storeLabel } from "@/lib/stores";
import { CopyButton } from "../copy-button";

export default async function ShoppingPage() {
  await connection();
  const db = getDb();
  const [items, stores] = await Promise.all([listItems(db), listStores(db)]);
  const storeOf = (i: Item) => storeLabel(i, stores);
  const groups = shoppingGroups(items);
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
                  {g.items.map((i) => <li key={i.id} className="inv-row">{shoppingLine(i, storeOf(i))}</li>)}
                </ul>
              </section>
            ))}
          </div>
          <CopyButton text={shoppingListText(items, storeOf)} />
        </>
      )}
    </main>
  );
}
