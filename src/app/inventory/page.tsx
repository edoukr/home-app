import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import {
  buyAmount,
  chipTone,
  groupByCategory,
  listItems,
  needsBuying,
  parseListMode,
  parseViewMode,
  rowChipText,
  STATE_LABELS,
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
import { formatAmount, formatQuantity, stepFor } from "@/lib/units";
import { STARTER_TITLE } from "@/lib/starter-pantry";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { setViewAction } from "./actions";
import { SheetProvider, SuggestionRow, type RowData } from "./item-row";
import { CountList, type CountRow } from "./count-list";
import { BoughtList, type BoughtRow } from "./bought-list";
import { ItemGroups } from "./item-groups";
import { DeleteToast } from "./delete-toast";

function rowData(item: Item, rates: Rates): RowData {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    onList: needsBuying(item),
    chip: rowChipText(item),
    tone: chipTone(item),
    sub: subText(item, rates[item.id]),
  };
}

function countRow(item: Item): CountRow {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    amount: String(item.amount),
    unit: item.unit,
    state: item.state,
    sub: item.counted ? `צריך ${formatAmount(item.min, item.unit)}` : "",
  };
}

/** For "קניתי": listed items buy what is missing; others start at one step. */
function boughtRow(item: Item, listed: boolean): BoughtRow {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    unit: item.unit,
    qty: formatQuantity(listed ? buyAmount(item) : stepFor(item.unit)).replace(/,/g, ""),
    sub: item.counted ? `יש ${formatAmount(item.amount, item.unit)}` : STATE_LABELS[item.state],
  };
}

const MODES = [
  { mode: "view", label: "מה יש", href: "/inventory" },
  { mode: "count", label: "ספירה", href: "/inventory?mode=count" },
  { mode: "bought", label: "קניתי", href: "/inventory?mode=bought" },
] as const;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ show?: string; starter?: string; undo?: string; gone?: string; mode?: string; bought?: string; done?: string }> }) {
  await connection();
  const db = getDb();
  const settings = await loadSettings(db);
  const [items, rates, stores] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays), listStores(db)]);
  const now = new Date();
  const onList = allLines(await loadSyncedSections(db, now, { items })).length;
  const maybe = suggestions(items, rates, settings.soonDays, now);
  // Items stay in their group when they get low: only the chip turns pink.
  const view = parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
  const query = await searchParams;
  const filter = parseFilter(query.show);
  const dash = buildDashboard(items, rates, settings.soonDays, now, onList);
  const shownItems = applyFilter(items, filter);
  const mode = parseListMode(query.mode);
  const grouped =
    view === "category"
      ? groupByCategory(shownItems).map((g) => ({ key: g.category, items: g.items }))
      : groupByStore(shownItems, stores).map((g) => ({ key: g.label, items: g.items }));
  const groups = grouped.map((g) => ({ key: g.key, rows: g.items.map((i) => rowData(i, rates)) }));

  return (
    <main>
      <RoomBand room="kitchen" paint="sage" title="מטבח" />
      <RoomTabs room="kitchen" current="inventory" />
      <BottomAction href="/inventory/new">+ פריט</BottomAction>

      {query.undo && query.gone && <DeleteToast key={query.undo} undoId={query.undo} text={query.gone.slice(0, 80)} />}
      {query.bought && query.done && <DeleteToast key={query.bought} kind="bought" undoId={query.bought} text={query.done.slice(0, 80)} />}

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
        <>
        <nav className="chips inv-modes" aria-label="מצב הרשימה">
          {MODES.map((m) => (
            <Link key={m.mode} href={m.href} className="chip-btn" aria-current={mode === m.mode ? "page" : undefined} replace scroll={false}>
              {m.label}
            </Link>
          ))}
        </nav>
        {mode === "count" ? (
          <CountList groups={grouped.map((g) => ({ key: g.key, rows: g.items.map(countRow) }))} />
        ) : mode === "bought" ? (
          <BoughtList
            key={query.bought ?? "bought"}
            listed={items.filter(needsBuying).sort((a, b) => a.name.localeCompare(b.name, "he")).map((i) => boughtRow(i, true))}
            all={[...items].sort((a, b) => a.name.localeCompare(b.name, "he")).map((i) => boughtRow(i, false))}
          />
        ) : (
        <SheetProvider>
          <div className="inv-tiles" data-testid="inv-tiles">
            {dash.out && (
              <Link href={withFrom("/inventory/shopping", "/inventory")} className="inv-tile inv-tile-link" aria-label={`נגמר: ${dash.out.count}`} data-testid="tile-out">
                <span className="inv-tile-title">נגמר <strong>{dash.out.count}</strong></span>
                <span className="inv-tile-names">{dash.out.names.join(", ")} {moreText(dash.out.more)}</span>
              </Link>
            )}
          </div>
          {filter && (
            <p className="inv-filter">
              <Link href={filterHref(null)} data-testid="clear-filter">הצגת הכול</Link>
            </p>
          )}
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
        </>
      )}
    </main>
  );
}
