import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import {
  chipLow,
  groupByCategory,
  listItems,
  lowCountText,
  parseViewMode,
  rowChipText,
  subText,
  suggestions,
  VIEW_COOKIE,
  type Item,
} from "@/lib/inventory";
import { applyFilter, buildDashboard, filterHref, moreText, parseFilter } from "@/lib/inventory-dashboard";
import { daysLeft, daysLeftText, loadRates, type Rates } from "@/lib/inventory-usage";
import { loadSyncedSections } from "@/lib/meals";
import { allLines } from "@/lib/shopping";
import { groupByStore, listStores } from "@/lib/stores";
import { formatAmount } from "@/lib/units";
import { STARTER_TITLE } from "@/lib/starter-pantry";
import { KitchenTabs } from "@/app/kitchen-tabs";
import { setViewAction } from "./actions";
import { SheetProvider, SuggestionRow, type RowData } from "./item-row";
import { ItemGroups } from "./item-groups";

function rowData(item: Item, rates: Rates): RowData {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    needNow: item.needNow,
    chip: rowChipText(item),
    low: chipLow(item),
    sub: subText(item, rates[item.id]),
    have: formatAmount(item.amount, item.unit),
    want: formatAmount(item.want, item.unit),
  };
}

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ show?: string; place?: string; starter?: string }> }) {
  await connection();
  const db = getDb();
  const settings = await loadSettings(db);
  const [items, rates, stores] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays), listStores(db)]);
  const now = new Date();
  const onList = allLines(await loadSyncedSections(db, now)).length;
  const maybe = suggestions(items, rates, settings.soonDays, now);
  // Items stay in their group when they get low: only the chip turns pink.
  const view = parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
  const query = await searchParams;
  const filter = parseFilter(query.show, query.place);
  const dash = buildDashboard(items, rates, settings.soonDays, now);
  const shownItems = applyFilter(items, filter);
  const groups =
    view === "category"
      ? groupByCategory(shownItems).map((g) => ({ key: g.category, rows: g.items.map((i) => rowData(i, rates)) }))
      : groupByStore(shownItems, stores).map((g) => ({ key: g.label, rows: g.items.map((i) => rowData(i, rates)) }));

  return (
    <main>
      <header className="room-header" data-paint="sage">
        <h1>מטבח</h1>
      </header>
      <KitchenTabs current="inventory" />

      <div className="inv-actions">
        <Link href="/inventory/new" className="button">+ פריט</Link>
      </div>

      {query.starter && (
        <p className="field-hint" role="status" data-testid="starter-done">{query.starter.slice(0, 80)}</p>
      )}

      {items.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          לחצו על ״+ פריט״ כדי להתחיל.
          <div className="inv-actions">
            <Link href="/inventory/starter" className="button button-quiet" data-testid="starter-link">{STARTER_TITLE}</Link>
          </div>
        </div>
      ) : (
        <SheetProvider>
          <div className="inv-tiles" data-testid="inv-tiles">
            {dash.places.length > 0 && (
              <section className="inv-tile" aria-labelledby="tile-home" data-testid="tile-home">
                <h2 id="tile-home" className="inv-tile-title">בבית עכשיו</h2>
                <ul className="inv-tile-places">
                  {dash.places.map((p) => (
                    <li key={p.place}>
                      <Link href={filterHref({ kind: "place", place: p.place })} className="inv-tile-link">
                        <span>{p.place}</span>
                        <strong>{p.count}</strong>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {dash.out && (
              <Link href={filterHref({ kind: "out" })} className="inv-tile inv-tile-link" aria-label={`נגמר: ${dash.out.count}`} data-testid="tile-out">
                <span className="inv-tile-title">נגמר <strong>{dash.out.count}</strong></span>
                <span className="inv-tile-names">{dash.out.names.join(", ")} {moreText(dash.out.more)}</span>
              </Link>
            )}
            {dash.maybe && (
              <a href="#inv-maybe" className="inv-tile inv-tile-link" aria-label={`אולי נגמר: ${dash.maybe.count}`} data-testid="tile-maybe">
                <span className="inv-tile-title">אולי נגמר? <strong>{dash.maybe.count}</strong></span>
                <span className="inv-tile-names">{dash.maybe.names.join(", ")} {moreText(dash.maybe.more)}</span>
              </a>
            )}
          </div>
          {filter && (
            <p className="inv-filter">
              <Link href={filterHref(null)} data-testid="clear-filter">הצגת הכול</Link>
            </p>
          )}
          <Link href={withFrom("/inventory/shopping", "/inventory")} className="inv-low-link" data-testid="low-link">{lowCountText(onList)}</Link>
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
          <ItemGroups groups={groups} />
        </SheetProvider>
      )}
    </main>
  );
}
