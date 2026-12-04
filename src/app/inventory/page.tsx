import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { groupByPlace, isLow, listItems, lowItems, type Item } from "@/lib/inventory";
import { adjustAmountAction } from "./actions";

function Row({ item }: { item: Item }) {
  const step = (delta: number, label: string, sign: string) => (
    <form action={adjustAmountAction}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="delta" value={String(delta)} />
      <button type="submit" className="step-btn" aria-label={`${label}: ${item.name}`}>{sign}</button>
    </form>
  );
  return (
    <li className="inv-row">
      <Link href={`/inventory/${item.id}`} className="inv-name">{item.name}</Link>
      <div className="inv-amount">
        {step(-1, "פחות", "−")}
        <span className="inv-count" aria-label={`כמות: ${item.name}`}>{item.amount}</span>
        {step(1, "עוד", "+")}
      </div>
    </li>
  );
}

export default async function InventoryPage() {
  await connection();
  const items = await listItems(getDb());
  const low = lowItems(items);
  // A low item is shown once, in the low section.
  const groups = groupByPlace(items.filter((i) => !isLow(i)));

  return (
    <main>
      <Link href="/" className="back">→ כל החדרים</Link>
      <header className="room-header" data-paint="sage">
        <h1>מלאי</h1>
        <p>מזווה</p>
      </header>

      <div className="inv-actions">
        <Link href="/inventory/new" className="button">+ פריט</Link>
        <Link href="/inventory/shopping" className="button button-quiet">רשימת קניות</Link>
      </div>

      {items.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          לחצו על ״+ פריט״ כדי להתחיל.
        </div>
      ) : (
        <>
          {low.length > 0 && (
            <section aria-labelledby="inv-low" className="inv-low">
              <h2 id="inv-low" className="section-title">חסר / עומד להיגמר</h2>
              <ul className="inv-list" data-testid="low-list">
                {low.map((i) => <Row key={i.id} item={i} />)}
              </ul>
            </section>
          )}
          {groups.map((g) => (
            <section key={g.place} aria-labelledby={`place-${g.place}`}>
              <h2 id={`place-${g.place}`} className="section-title">{g.place}</h2>
              <ul className="inv-list">
                {g.items.map((i) => <Row key={i.id} item={i} />)}
              </ul>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
