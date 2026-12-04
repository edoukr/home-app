import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { groupByPlace, listItems, lowItems, needsBuying, type Item } from "@/lib/inventory";
import { daysLeft, daysLeftText, loadRates, type Rates } from "@/lib/inventory-usage";
import { formatAmount } from "@/lib/units";
import { adjustAmountAction } from "./actions";

function Row({ item, rates }: { item: Item; rates: Rates }) {
  const rate = rates[item.id];
  const step = (delta: number, label: string, sign: string) => (
    <form action={adjustAmountAction}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="delta" value={String(delta)} />
      <button type="submit" className="step-btn" aria-label={`${label}: ${item.name}`}>{sign}</button>
    </form>
  );
  return (
    <li className="inv-row">
      <div className="inv-info">
        <Link href={`/inventory/${item.id}`} className="inv-name">{item.name}</Link>
        {rate !== undefined && <span className="inv-sub">{daysLeftText(daysLeft(item, rate))}</span>}
      </div>
      <div className="inv-amount">
        {step(-1, "פחות", "−")}
        <span className="inv-count" aria-label={`כמות: ${item.name}`}>{formatAmount(item.amount, item.unit)}</span>
        {step(1, "עוד", "+")}
      </div>
    </li>
  );
}

export default async function InventoryPage() {
  await connection();
  const db = getDb();
  const [items, rates] = await Promise.all([listItems(db), loadRates(db)]);
  const low = lowItems(items, rates);
  // A low item is shown once, in the low section.
  const groups = groupByPlace(items.filter((i) => !needsBuying(i, rates)));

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
              <h2 id="inv-low" className="section-title">צריך לקנות</h2>
              <ul className="inv-list" data-testid="low-list">
                {low.map((i) => <Row key={i.id} item={i} rates={rates} />)}
              </ul>
            </section>
          )}
          {groups.map((g) => (
            <section key={g.place} aria-labelledby={`place-${g.place}`}>
              <h2 id={`place-${g.place}`} className="section-title">{g.place}</h2>
              <ul className="inv-list">
                {g.items.map((i) => <Row key={i.id} item={i} rates={rates} />)}
              </ul>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
