"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useOptimistic, useState, useTransition, type ReactNode } from "react";
import type { ChipTone } from "@/lib/inventory";
import { deleteItemsAction, rowAction, type RowAction } from "./actions";
import { useGone } from "./gone-toast";
import { useSuggestionToast } from "./suggestion-toast";

export type RowData = {
  id: string;
  name: string;
  counted: boolean;
  /** On the shopping list: the chip is rose and "צריך לקנות" is ticked. */
  onList: boolean;
  /** "3", "250 גרם" or the state. */
  chip: string;
  tone: ChipTone;
  /** Small line: place · "ברשימה · לקנות 1" or "צריך 2" · rate. */
};

type Menu = { openId: string | null; setOpenId: (id: string | null) => void };
const MenuContext = createContext<Menu>({ openId: null, setOpenId: () => {} });

/** Remembers which row has its "⋯" menu open: one at a time, and it stays open when the row repaints. */
export function SheetProvider({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return <MenuContext.Provider value={{ openId, setOpenId }}>{children}</MenuContext.Provider>;
}

/** Select mode: the row is one big checkbox. */
export type RowPick = { checked: boolean; onToggle: () => void };

const TONE_CLASS: Record<ChipTone, string> = { plain: "", have: " inv-chip-have", soon: " inv-chip-soon", list: " inv-chip-low" };

/** The amount or state, painted: rose on the list, sage "יש", ochre "נגמר בקרוב". Not a button: amounts change in ספירה or on the item page. */
export function StockChip({ item }: { item: Pick<RowData, "chip" | "tone" | "name"> }) {
  return (
    <span className={`inv-chip inv-chip-static${TONE_CLASS[item.tone]}`} data-testid="stock-chip" aria-label={`${item.name}: ${item.chip}`}>
      {item.chip}
    </span>
  );
}

/** One row of "מה יש": name, the amount and a "⋯" menu (צריך לקנות, עריכה, העתקה, מחיקה). In select mode, a checkbox. */
export function ItemRow({ item, pick }: { item: RowData; pick?: RowPick }) {
  const { openId, setOpenId } = useContext(MenuContext);
  const open = openId === item.id;
  const [, startTransition] = useTransition();
  // The tick follows the tap at once; the server's answer replaces it.
  const [onList, setOnList] = useOptimistic(item.onList);
  const [goneToast, onResult] = useGone(item.name);
  const router = useRouter();
  const pathname = usePathname();
  const remove = () =>
    startTransition(async () => {
      const result = await deleteItemsAction([item.id]);
      setOpenId(null);
      if (result.undoId) {
        const next = new URLSearchParams(window.location.search);
        next.set("undo", result.undoId);
        next.set("gone", result.text);
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      }
    });

  if (pick) {
    return (
      <li className="inv-item" id={`item-${item.id}`}>
        <label className="inv-row inv-pick">
          <input type="checkbox" checked={pick.checked} onChange={pick.onToggle} aria-label={`בחירה: ${item.name}`} />
          <span className="inv-info">
            <span className="inv-name">{item.name}</span>
          </span>
        </label>
      </li>
    );
  }

  return (
    <li className="inv-item" id={`item-${item.id}`}>
      <div className="inv-row">
        <div className="inv-info">
          <Link href={`/inventory/${item.id}`} prefetch={false} className="inv-name">{item.name}</Link>
        </div>
        <StockChip item={item} />
        <button type="button" className="inv-more" aria-label={`פעולות: ${item.name}`} aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
          ⋯
        </button>
      </div>
      {open && (
        <div className="inv-menu" role="group" aria-label={`פעולות: ${item.name}`}>
          <label className="inv-menu-item">
            <input
              type="checkbox"
              checked={onList}
              onChange={(e) => {
                const on = e.target.checked;
                startTransition(async () => {
                  setOnList(on);
                  onResult(await rowAction(item.id, { kind: "list", on }));
                });
              }}
            />
            <span>צריך לקנות</span>
          </label>
          <Link className="inv-menu-item" href={`/inventory/${item.id}`} prefetch={false}>עריכה</Link>
          <Link className="inv-menu-item" href={`/inventory/new?copy=${encodeURIComponent(item.id)}&from=${encodeURIComponent("/inventory")}`} prefetch={false}>העתקה לפריט חדש</Link>
          <button type="button" className="inv-menu-item" onClick={remove}>מחיקה</button>
        </div>
      )}
      {goneToast}
    </li>
  );
}

/** A row of "אולי נגמר?": add to the list, or hide for a week. */
export function SuggestionRow({ id, name, sub }: { id: string; name: string; sub: string }) {
  const [, startTransition] = useTransition();
  const [goneToast, onResult] = useGone(name);
  const toast = useSuggestionToast();
  const run = (action: RowAction) =>
    startTransition(async () => {
      const result = await rowAction(id, action);
      onResult(result);
      if (result.gone || result.error) return;
      const add = action.kind === "addToList";
      toast({ id, kind: add ? "add" : "dismiss", text: add ? `נוסף לרשימה: ${name}` : `לא נציע את ${name} השבוע` });
    });
  return (
    <li className="inv-item">
      <div className="inv-row">
        <div className="inv-info">
          <Link href={`/inventory/${id}`} prefetch={false} className="inv-name">{name}</Link>
          <span className="inv-sub">{sub}</span>
        </div>
      </div>
      <div className="sug-actions">
        <button type="button" className="button" aria-label={`הוסף לרשימה: ${name}`} onClick={() => run({ kind: "addToList" })}>הוסף לרשימה</button>
        <button type="button" className="button button-quiet" aria-label={`לא צריך: ${name}`} onClick={() => run({ kind: "dismiss" })}>לא צריך</button>
      </div>
      {goneToast}
    </li>
  );
}
