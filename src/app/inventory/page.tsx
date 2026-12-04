import { BackLink } from "@/app/back-link";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import {
  chipLow,
  chipText,
  groupByCategory,
  listItems,
  lowCountText,
  lowItems,
  parseViewMode,
  subText,
  suggestions,
  VIEW_COOKIE,
  type Item,
} from "@/lib/inventory";
import { daysLeft, daysLeftText, loadRates, type Rates } from "@/lib/inventory-usage";
import { groupByStore, listStores } from "@/lib/stores";
import { formatAmount } from "@/lib/units";
import { setViewAction } from "./actions";
import { ItemRow, SheetProvider, SuggestionRow } from "./item-row";

function Row({ item, rates }: { item: Item; rates: Rates }) {
  return (
    <ItemRow
      item={{
        id: item.id,
        name: item.name,
        counted: item.counted,
        needNow: item.needNow,
        chip: chipText(item),
        low: chipLow(item),
        sub: subText(item, rates[item.id]),
        have: formatAmount(item.amount, item.unit),
        want: formatAmount(item.want, item.unit),
      }}
    />
  );
}

export default async function InventoryPage() {
  await connection();
  const db = getDb();
  const settings = await loadSettings(db);
  const [items, rates, stores] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays), listStores(db)]);
  const now = new Date();
  const low = lowItems(items);
  const maybe = suggestions(items, rates, settings.soonDays, now);
  // Items stay in their group when they get low: only the chip turns pink.
  const view = parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
  const groups =
    view === "category"
      ? groupByCategory(items).map((g) => ({ key: g.category, items: g.items }))
      : groupByStore(items, stores).map((g) => ({ key: g.label, items: g.items }));

  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sage">
        <h1>מלאי</h1>
        <p>מזווה</p>
      </header>

      <div className="inv-actions">
        <Link href="/inventory/new" className="button">+ פריט</Link>
        <Link href={withFrom("/inventory/shopping", "/inventory")} className="button button-quiet">רשימת קניות</Link>
        <Link href={withFrom("/meals", "/inventory")} className="button button-quiet">ארוחות</Link>
      </div>

      {items.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          לחצו על ״+ פריט״ כדי להתחיל.
        </div>
      ) : (
        <SheetProvider>
          <Link href={withFrom("/inventory/shopping", "/inventory")} className="inv-low-link" data-testid="low-link">{lowCountText(low.length)}</Link>
          {maybe.length > 0 && (
            <section aria-labelledby="inv-maybe" className="inv-maybe">
              <h2 id="inv-maybe" className="section-title">אולי נגמר?</h2>
              <ul className="inv-list" data-testid="maybe-list">
                {maybe.map((i) => (
                  <SuggestionRow key={i.id} id={i.id} name={i.name} sub={daysLeftText(daysLeft(i, rates[i.id]))} />
                ))}
              </ul>
            </section>
          )}
          <form action={setViewAction} className="chips inv-view" aria-label="תצוגה">
            <button type="submit" name="view" value="category" className="chip-btn" aria-pressed={view === "category"}>לפי קטגוריה</button>
            <button type="submit" name="view" value="store" className="chip-btn" aria-pressed={view === "store"}>לפי חנות</button>
          </form>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`group-${g.key}`}>
              <h2 id={`group-${g.key}`} className="section-title">{g.key} ({g.items.length})</h2>
              <ul className="inv-list">
                {g.items.map((i) => <Row key={i.id} item={i} rates={rates} />)}
              </ul>
            </section>
          ))}
        </SheetProvider>
      )}
    </main>
  );
}
