import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { groupByCategory, groupByPlace, listItems, lowItems, needsBuying, parseViewMode, VIEW_COOKIE, type Item } from "@/lib/inventory";
import { daysLeft, daysLeftText, loadRates, type Rates } from "@/lib/inventory-usage";
import { formatAmount } from "@/lib/units";
import { adjustAmountAction, setViewAction } from "./actions";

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
  const settings = await loadSettings(db);
  const [items, rates] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays)]);
  const low = lowItems(items, rates, settings.soonDays);
  // A low item is shown once, in the low section.
  const view = parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
  const rest = items.filter((i) => !needsBuying(i, rates, settings.soonDays));
  const groups =
    view === "category"
      ? groupByCategory(rest).map((g) => ({ key: g.category, items: g.items }))
      : groupByPlace(rest).map((g) => ({ key: g.place, items: g.items }));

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
          <form action={setViewAction} className="chips inv-view" aria-label="תצוגה">
            <button type="submit" name="view" value="category" className="chip-btn" aria-pressed={view === "category"}>לפי קטגוריה</button>
            <button type="submit" name="view" value="place" className="chip-btn" aria-pressed={view === "place"}>לפי מקום</button>
          </form>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`group-${g.key}`}>
              <h2 id={`group-${g.key}`} className="section-title">{g.key} ({g.items.length})</h2>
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
