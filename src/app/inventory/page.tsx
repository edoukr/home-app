import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { compareNames } from "@/lib/name-order";
import { boughtListed, mealLinesByItem, mealQty } from "@/lib/bought-meals";
import { ONE_OFFS, type OneOff } from "@/lib/shopping";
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
  suggestions,
  VIEW_COOKIE,
  type Item,
} from "@/lib/inventory";
import { daysLeft, daysLeftText, loadRates } from "@/lib/inventory-usage";
import { groupByStore, listStores } from "@/lib/stores";
import { formatAmountWithUnit, formatQuantity, stepFor } from "@/lib/units";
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

/** A "מה יש" row: the name, the amount chip and "⋯". No small line under the name (less text, 2026-12-12). */
function rowData(item: Item): RowData {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    onList: needsBuying(item),
    chip: rowChipText(item),
    tone: chipTone(item),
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
    sub: item.counted ? `צריך ${formatAmountWithUnit(item.min, item.unit)}` : "",
  };
}

/** For "קניתי": listed items buy what is missing; others start at one step. */
function boughtRow(item: Item, listed: boolean, mealQtyOverride?: number): BoughtRow {
  return {
    id: item.id,
    name: item.name,
    counted: item.counted,
    unit: item.unit,
    qty: formatQuantity(mealQtyOverride ?? (listed ? buyAmount(item) : stepFor(item.unit))).replace(/,/g, ""),
    sub: item.counted ? `יש ${formatAmountWithUnit(item.amount, item.unit)}` : STATE_LABELS[item.state],
  };
}

const MODES = [
  { mode: "view", label: "מה יש", href: "/inventory" },
  { mode: "count", label: "ספירה", href: "/inventory?mode=count" },
  { mode: "bought", label: "קניתי", href: "/inventory?mode=bought" },
] as const;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ show?: string; starter?: string; undo?: string; gone?: string; mode?: string; bought?: string; done?: string; saved?: string; said?: string }> }) {
  await connection();
  const db = getDb();
  const settings = await loadSettings(db);
  const [items, rates, stores] = await Promise.all([listItems(db), loadRates(db, new Date(), settings.windowDays), listStores(db)]);
  const now = new Date();
  const maybe = suggestions(items, rates, settings.soonDays, now);
  // Items stay in their group when they get low: only the chip turns pink.
  const view = parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
  const query = await searchParams;
  const mode = parseListMode(query.mode);
  const meals = mode === "bought" ? mealLinesByItem(items, await db.repo<OneOff>(ONE_OFFS).list()) : new Map<string, OneOff[]>();
  const grouped =
    view === "category"
      ? groupByCategory(items).map((g) => ({ key: g.category, items: g.items }))
      : groupByStore(items, stores).map((g) => ({ key: g.label, items: g.items }));
  const groups = grouped.map((g) => ({ key: g.key, rows: g.items.map(rowData) }));

  return (
    <main>
      <RoomBand
        room="kitchen"
        paint="sage"
        title="מטבח"
        extra={
          <form action={setViewAction} className="seg inv-view" aria-label="תצוגה">
            <button type="submit" name="view" value="category" aria-pressed={view === "category"}>לפי קטגוריה</button>
            <button type="submit" name="view" value="store" aria-pressed={view === "store"}>לפי חנות</button>
          </form>
        }
      />
      <RoomTabs room="kitchen" current="inventory" />
      {query.undo && query.gone && <DeleteToast key={query.undo} undoId={query.undo} text={query.gone.slice(0, 80)} />}
      {query.saved && query.said && <DeleteToast key={query.saved} kind="saved" undoId={query.saved} text={query.said.slice(0, 80)} />}
      {query.bought && query.done && <DeleteToast key={query.bought} kind="bought" undoId={query.bought} text={query.done.slice(0, 80)} />}

      {query.starter && (
        <p className="field-hint" role="status" data-testid="starter-done">{query.starter.slice(0, 80)}</p>
      )}

      {items.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פריטים</strong>
          <div className="inv-actions">
            <Link href="/inventory/starter" className="button button-quiet" data-testid="starter-link">{STARTER_TITLE}</Link>
          </div>
          <BottomAction href="/inventory/new">+ פריט</BottomAction>
        </div>
      ) : (
        <>
        <nav className="seg inv-modes" aria-label="מצב הרשימה">
          {MODES.map((m) => (
            <Link key={m.mode} href={m.href} aria-current={mode === m.mode ? "page" : undefined} replace scroll={false}>
              {m.label}
            </Link>
          ))}
        </nav>
        {mode === "count" ? (
          <>
            <CountList groups={grouped.map((g) => ({ key: g.key, rows: g.items.map(countRow) }))} />
            <BottomAction href="/inventory/new">+ פריט</BottomAction>
          </>
        ) : mode === "bought" ? (
          <BoughtList
            key={query.bought ?? "bought"}
            listed={boughtListed(items, meals)
              .sort((a, b) => compareNames(a.item.name, b.item.name))
              .map(({ item, mealOnly }) => boughtRow(item, true, mealOnly ? mealQty(item, meals.get(item.id) ?? []) : undefined))}
            all={[...items].sort((a, b) => compareNames(a.name, b.name)).map((i) => boughtRow(i, false))}
          />
        ) : (
        <SheetProvider>
          <ItemGroups groups={groups}>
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
          </ItemGroups>
        </SheetProvider>
        )}
        </>
      )}
    </main>
  );
}
