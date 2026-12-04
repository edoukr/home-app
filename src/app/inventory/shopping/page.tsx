import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listItems, lowItems, shoppingLine, shoppingListText } from "@/lib/inventory";
import { loadRates } from "@/lib/inventory-usage";
import { CopyButton } from "../copy-button";

export default async function ShoppingPage() {
  await connection();
  const db = getDb();
  const [items, rates] = await Promise.all([listItems(db), loadRates(db)]);
  const low = lowItems(items, rates);
  return (
    <main>
      <Link href="/inventory" className="back">→ מלאי</Link>
      <header className="room-header" data-paint="sage">
        <h1>רשימת קניות</h1>
      </header>
      {low.length === 0 ? (
        <div className="empty">
          <strong>אין מה לקנות</strong>
          הכול במלאי.
        </div>
      ) : (
        <>
          <ul className="inv-list" data-testid="shopping-list">
            {low.map((i) => <li key={i.id} className="inv-row">{shoppingLine(i)}</li>)}
          </ul>
          <CopyButton text={shoppingListText(items, rates)} />
        </>
      )}
    </main>
  );
}
