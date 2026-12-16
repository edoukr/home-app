"use client";

import { useRef, useState, useTransition } from "react";
import { STATE_LABELS, STOCK_STATES, type StockState } from "@/lib/inventory";
import { rowAction } from "./actions";

export type CountRow = {
  id: string;
  name: string;
  counted: boolean;
  /** What we have now, as the input shows it: "1.5". */
  amount: string;
  unit: string;
  state: StockState;
  /** "צריך 2 ליטר", "" for items we do not count. */
  sub: string;
};
export type CountGroup = { key: string; rows: CountRow[] };

/** One amount box. Saves on Enter (then the next box) or when leaving it, only when it changed. */
function AmountInput({ row, onNext }: { row: CountRow; onNext: (el: HTMLInputElement) => void }) {
  // The last value sent (not the last one answered), so a quick change back is not skipped as "unchanged".
  const sent = useRef(row.amount);
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();
  const save = (el: HTMLInputElement) => {
    const value = el.value.trim();
    if (value === sent.current) return;
    const before = sent.current;
    sent.current = value;
    startTransition(async () => {
      const result = await rowAction(row.id, { kind: "amount", value });
      setError(result.error ?? "");
      if (result.error && sent.current === value) sent.current = before;
    });
  };
  return (
    <span className="inv-qty-wrap">
      <label className="inv-qty">
        <input
          inputMode="decimal"
          enterKeyHint="next"
          autoComplete="off"
          defaultValue={row.amount}
          data-count-input
          aria-label={`כמה יש: ${row.name}`}
          aria-invalid={!!error}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => save(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            onNext(e.currentTarget);
          }}
        />
        <span>{row.unit}</span>
      </label>
      {error && <small className="field-error" role="alert">{error}</small>}
    </span>
  );
}

/** יש / נגמר בקרוב / נגמר: one tap picks, the picked one is painted. */
function StateButtons({ row }: { row: CountRow }) {
  const [state, setState] = useState(row.state);
  const [, startTransition] = useTransition();
  return (
    <div className="inv-states" role="group" aria-label={`מצב: ${row.name}`}>
      {STOCK_STATES.map((s) => (
        <button
          key={s}
          type="button"
          className={`inv-state inv-state-${s}`}
          aria-pressed={state === s}
          onClick={() => {
            setState(s);
            startTransition(async () => void (await rowAction(row.id, { kind: "state", state: s })));
          }}
        >
          {STATE_LABELS[s]}
        </button>
      ))}
    </div>
  );
}

/** "ספירה": type what we have, the number keyboard stays up from item to item. */
export function CountList({ groups }: { groups: CountGroup[] }) {
  const list = useRef<HTMLDivElement>(null);
  // Enter moves on; leaving the box (blur) saves it.
  const next = (el: HTMLInputElement) => {
    const all = [...(list.current?.querySelectorAll<HTMLInputElement>("[data-count-input]") ?? [])];
    const after = all[all.indexOf(el) + 1];
    if (after) after.focus();
    else el.blur();
  };
  return (
    <div ref={list} data-testid="count-list">
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`count-${g.key}`}>
          <h2 id={`count-${g.key}`} className="section-title">{g.key} ({g.rows.length})</h2>
          <ul className="inv-list">
            {g.rows.map((r) => (
              <li key={r.id} className="inv-item">
                <div className="inv-row">
                  <div className="inv-info">
                    <span className="inv-name">{r.name}</span>
                    {r.sub && <span className="inv-sub">{r.sub}</span>}
                  </div>
                  {r.counted ? <AmountInput row={r} onNext={next} /> : <StateButtons row={r} />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
