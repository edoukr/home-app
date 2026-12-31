"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { STATE_LABELS, STOCK_STATES, type StockState } from "@/lib/inventory";
import { rowAction } from "./actions";
import { attempt } from "@/lib/save-failed";
import { useGone } from "./gone-toast";
import { useSaveFailed } from "./save-failed-toast";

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

/** One amount box. Saves 0.5s after typing stops, on Enter (then the next box), on blur, and when the page is hidden or left. Only when it changed. */
function AmountInput({ row, onNext }: { row: CountRow; onNext: (el: HTMLInputElement) => void }) {
  const saved = useRef(row.amount);
  const typed = useRef(row.amount);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [error, setError] = useState("");
  const [goneToast, onResult] = useGone(row.name);
  const [failToast, fail] = useSaveFailed();
  const [, startTransition] = useTransition();
  const retry = useRef<() => void>(() => {});
  const save = useCallback(() => {
    clearTimeout(timer.current);
    const value = typed.current.trim();
    if (value === saved.current) return;
    const before = saved.current;
    saved.current = value;
    startTransition(async () => {
      const sent = await attempt(() => rowAction(row.id, { kind: "amount", value }));
      if (!sent.ok) {
        if (saved.current === value) saved.current = before;
        fail(row.name, () => retry.current());
        return;
      }
      const result = sent.value;
      setError(result.error ?? "");
      onResult(result);
      if (result.error && saved.current === value) saved.current = before;
    });
  }, [row.id, row.name, onResult, fail]);
  useEffect(() => {
    retry.current = save;
  }, [save]);
  // A phone back gesture, app switch or lock skips blur: save what was typed on those too.
  useEffect(() => {
    const run = save;
    const hidden = () => document.visibilityState === "hidden" && run();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", run);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", run);
      run();
    };
  }, [save]);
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
          onChange={(e) => {
            typed.current = e.currentTarget.value;
            clearTimeout(timer.current);
            timer.current = setTimeout(save, 500);
          }}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            onNext(e.currentTarget);
          }}
        />
        <span>{row.unit}</span>
      </label>
      {error && <small className="field-error" role="alert">{error}</small>}
      {goneToast}
      {failToast}
    </span>
  );
}

/** יש / נגמר בקרוב / נגמר: one tap picks, the picked one is painted. */
function StateButtons({ row }: { row: CountRow }) {
  const [state, setState] = useState(row.state);
  const [goneToast, onResult] = useGone(row.name);
  const [failToast, fail] = useSaveFailed();
  const [, startTransition] = useTransition();
  const pick = (s: StockState) => {
    const before = state;
    setState(s);
    startTransition(async () => {
      const sent = await attempt(() => rowAction(row.id, { kind: "state", state: s }));
      if (sent.ok) onResult(sent.value);
      else {
        setState(before);
        fail(row.name, () => pick(s));
      }
    });
  };
  return (
    <div className="inv-states" role="group" aria-label={`מצב: ${row.name}`}>
      {STOCK_STATES.map((s) => (
        <button
          key={s}
          type="button"
          className={`inv-state inv-state-${s}`}
          aria-pressed={state === s}
          onClick={() => pick(s)}
        >
          {STATE_LABELS[s]}
        </button>
      ))}
      {goneToast}
      {failToast}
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
    if (after) {
      after.focus();
      // focus() leaves a box that sits under the fixed "+ פריט" button where it is.
      after.scrollIntoView({ block: "nearest" });
    } else el.blur();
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
