"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { boughtText, QTY_ERROR } from "@/lib/inventory";
import { matchesSearch } from "@/lib/inventory-search";
import { boughtAction } from "./actions";

export type BoughtRow = {
  id: string;
  name: string;
  counted: boolean;
  unit: string;
  /** What we buy by default: the missing amount ("2"), one step for an item added by hand. */
  qty: string;
  /** "יש 1 ליטר" or the state. */
  sub: string;
};

type Line = BoughtRow & { on: boolean; typed: string };

/**
 * "קניתי": what is on the list, ticked, with the amount that was missing. Change it to what you bought,
 * untick what you did not buy, add what was not on the list. "עדכון המלאי" adds it all to what we have.
 */
export function BoughtList({ listed, all }: { listed: BoughtRow[]; all: BoughtRow[] }) {
  const [lines, setLines] = useState<Line[]>(listed.map((r) => ({ ...r, on: true, typed: r.qty })));
  const [name, setName] = useState("");
  const [addError, setAddError] = useState("");
  const [badId, setBadId] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const ticked = lines.filter((l) => l.on);
  const set = (id: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const add = () => {
    const typed = name.trim();
    if (!typed) return;
    const found = all.find((r) => r.name === typed) ?? all.find((r) => matchesSearch(r.name, typed));
    if (!found) {
      setAddError("אין פריט כזה במלאי");
      return;
    }
    setAddError("");
    setName("");
    if (lines.some((l) => l.id === found.id)) set(found.id, { on: true });
    else setLines((ls) => [...ls, { ...found, on: true, typed: found.qty }]);
  };

  const save = () =>
    startTransition(async () => {
      const result = await boughtAction(ticked.map((l) => ({ id: l.id, qty: l.typed })));
      if (!result.ok) {
        setBadId(result.badId);
        return;
      }
      const query = new URLSearchParams();
      if (result.undoId) {
        query.set("bought", result.undoId);
        query.set("done", boughtText(result.count));
      }
      router.replace(query.size ? `${pathname}?${query.toString()}` : pathname, { scroll: false });
    });

  return (
    <div data-testid="bought-list">
      <p className="field-hint">
        {listed.length > 0 ? "מה שהיה ברשימה, עם הכמות שחסרה. משנים למה שקניתם בפועל." : "אין כלום ברשימת הקניות. אפשר להוסיף כאן מה שקניתם."}
      </p>
      <ul className="inv-list">
        {lines.map((l) => (
          <li key={l.id} className="inv-item">
            <div className="inv-row">
              <input type="checkbox" className="inv-tick" checked={l.on} onChange={(e) => set(l.id, { on: e.target.checked })} aria-label={`קניתי: ${l.name}`} />
              <div className="inv-info">
                <span className="inv-name">{l.name}</span>
                <span className="inv-sub">{l.sub}</span>
              </div>
              {l.counted && (
                <span className="inv-qty-wrap">
                  <label className="inv-qty">
                    <span aria-hidden="true">+</span>
                    <input
                      inputMode="decimal"
                      autoComplete="off"
                      value={l.typed}
                      aria-label={`כמה קניתי: ${l.name}`}
                      aria-invalid={badId === l.id}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        set(l.id, { typed: e.target.value, on: true });
                        if (badId === l.id) setBadId("");
                      }}
                    />
                    <span>{l.unit}</span>
                  </label>
                  {badId === l.id && <small className="field-error" role="alert">{QTY_ERROR}</small>}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="inv-search inv-bought-add">
        <input
          type="text"
          list="bought-names"
          aria-label="קניתי עוד משהו"
          placeholder="קניתי עוד משהו? שם הפריט"
          value={name}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
            setAddError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="chip-btn" onClick={add}>הוספה</button>
      </div>
      <datalist id="bought-names">
        {all.map((r) => (
          <option key={r.id} value={r.name} />
        ))}
      </datalist>
      {addError && <p className="field-error" role="alert">{addError}</p>}
      <button type="button" className="button inv-bought-save" disabled={pending || ticked.length === 0} onClick={save}>
        {pending ? "שומר…" : `עדכון המלאי (${ticked.length})`}
      </button>
    </div>
  );
}
