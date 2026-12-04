"use client";

import Link from "next/link";
import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { rowAction, type RowAction } from "./actions";

export type RowData = {
  id: string;
  name: string;
  counted: boolean;
  needNow: boolean;
  /** "1 מתוך 2" or the state. */
  chip: string;
  low: boolean;
  /** Small line: place · rate · "חסר 1". */
  sub: string;
  /** For the sheet: "2", "3 ק״ג". */
  have: string;
  want: string;
};

type Sheet = { openId: string | null; setOpenId: (id: string | null) => void };
const SheetContext = createContext<Sheet>({ openId: null, setOpenId: () => {} });

/** Remembers which row has its sheet open. A row can move between sections (it gets low) and must stay open. */
export function SheetProvider({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return <SheetContext.Provider value={{ openId, setOpenId }}>{children}</SheetContext.Provider>;
}

/** One inventory row: name, chip (opens the sheet, or cycles the state) and the cart. */
export function ItemRow({ item }: { item: RowData }) {
  const { openId, setOpenId } = useContext(SheetContext);
  const open = openId === item.id;
  const [, startTransition] = useTransition();
  // Never disable buttons while saving: fast taps must all count.
  const run = (action: RowAction) => startTransition(() => rowAction(item.id, action));
  const chipClass = `inv-chip${item.low ? " inv-chip-low" : ""}`;

  return (
    <li className="inv-item">
      <div className="inv-row">
        <div className="inv-info">
          <Link href={`/inventory/${item.id}`} className="inv-name">{item.name}</Link>
          <span className="inv-sub">{item.sub}</span>
        </div>
        {item.counted ? (
          <button type="button" className={chipClass} aria-label={`כמות: ${item.name}`} aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
            {item.chip}
          </button>
        ) : (
          <button type="button" className={chipClass} aria-label={`מצב: ${item.name}`} onClick={() => run({ kind: "state" })}>
            {item.chip}
          </button>
        )}
        <button type="button" className="cart-btn" aria-label={`צריך לקנות: ${item.name}`} aria-pressed={item.needNow} onClick={() => run({ kind: "cart" })}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 4h2l2.4 11h10.2L20 7H6.2" />
            <circle cx="9" cy="19.5" r="1.3" />
            <circle cx="17" cy="19.5" r="1.3" />
          </svg>
        </button>
      </div>
      {open && item.counted && (
        <div className="inv-sheet" role="group" aria-label={`עריכת כמות: ${item.name}`}>
          <div className="sheet-line">
            <span>יש עכשיו</span>
            <button type="button" className="step-btn" aria-label={`פחות: ${item.name}`} onClick={() => run({ kind: "have", direction: -1 })}>−</button>
            <span className="inv-count" aria-label={`יש עכשיו: ${item.name}`}>{item.have}</span>
            <button type="button" className="step-btn" aria-label={`עוד: ${item.name}`} onClick={() => run({ kind: "have", direction: 1 })}>+</button>
          </div>
          <div className="sheet-line">
            <span>צריך שיהיה</span>
            <button type="button" className="step-btn" aria-label={`פחות צריך: ${item.name}`} onClick={() => run({ kind: "want", direction: -1 })}>−</button>
            <span className="inv-count" aria-label={`צריך שיהיה: ${item.name}`}>{item.want}</span>
            <button type="button" className="step-btn" aria-label={`עוד צריך: ${item.name}`} onClick={() => run({ kind: "want", direction: 1 })}>+</button>
          </div>
          <button type="button" className="button button-quiet" onClick={() => run({ kind: "haveAll" })}>יש לנו הכול</button>
        </div>
      )}
    </li>
  );
}

/** A row of "אולי נגמר?": add to the list, or hide for a week. */
export function SuggestionRow({ id, name, sub }: { id: string; name: string; sub: string }) {
  const [, startTransition] = useTransition();
  const run = (action: RowAction) => startTransition(() => rowAction(id, action));
  return (
    <li className="inv-item">
      <div className="inv-row">
        <div className="inv-info">
          <Link href={`/inventory/${id}`} className="inv-name">{name}</Link>
          <span className="inv-sub">{sub}</span>
        </div>
      </div>
      <div className="sug-actions">
        <button type="button" className="button" aria-label={`הוסף לרשימה: ${name}`} onClick={() => run({ kind: "addToList" })}>הוסף לרשימה</button>
        <button type="button" className="button button-quiet" aria-label={`לא צריך: ${name}`} onClick={() => run({ kind: "dismiss" })}>לא צריך</button>
      </div>
    </li>
  );
}
