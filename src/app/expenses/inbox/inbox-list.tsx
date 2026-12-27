"use client";

import { useRef, useState, useTransition } from "react";
import { pickedText, type InboxChoice, type InboxDay, type InboxRow } from "@/lib/bank-inbox";
import { CATEGORIES } from "@/lib/expenses";
import { approveAction, approvePickedAction, ignoreAction, ignorePickedAction } from "./actions";

/** A row with what its chips start on. */
export type InboxRowView = InboxRow & { startCategory: string; startPayer: string; known: boolean };
export type PayerOption = { email: string; label: string };

/**
 * The bank inbox list. Each row: a checkbox, then "אישור" and "התעלם" in plain sight (Edo, 2026-12-17, #1148).
 * With rows ticked, the bottom bar acts on the ticked ones; with none, it approves all (or the known ones).
 */
export function InboxList({ days, payers, knownCount }: { days: (Omit<InboxDay, "rows"> & { rows: InboxRowView[] })[]; payers: PayerOption[]; knownCount: number }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const forms = useRef(new Map<string, HTMLFormElement>());
  const ids = days.flatMap((d) => d.rows.map((r) => r.id));
  // A row approved or ignored on its own leaves the inbox, and the pick with it.
  const chosen = ids.filter((id) => picked.has(id));
  const allPicked = chosen.length === ids.length;
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const run = (act: () => Promise<void>) => {
    setPicked(new Set());
    startTransition(act);
  };
  const knownIds = days.flatMap((d) => d.rows.filter((r) => r.known).map((r) => r.id));
  // What each row's selects show now, so every approve button saves what is on screen.
  const choices = (of: string[] = chosen): InboxChoice[] =>
    of.map((id) => {
      const form = forms.current.get(id);
      const data = form ? new FormData(form) : undefined;
      return { id, category: String(data?.get("category") ?? ""), paidBy: String(data?.get("paidBy") ?? "") };
    });

  return (
    <>
      <div data-testid="inbox">
        {days.map((day) => (
          <section key={day.date}>
            <h2 className="inbox-day">{day.date}</h2>
            <ul className="inbox-list">
              {day.rows.map((r) => (
                <li key={r.id} id={`tx-${r.id}`} className="inbox-row" data-picked={picked.has(r.id) || undefined}>
                  {/* React escapes all text here: the names come from the bank. */}
                  <form
                    action={approveAction}
                    className="inbox-line"
                    ref={(el) => {
                      if (el) forms.current.set(r.id, el);
                      else forms.current.delete(r.id);
                    }}
                  >
                    <input type="hidden" name="id" value={r.id} />
                    <div className="inbox-text">
                      <div className="inbox-head">
                        <label className="inbox-pick">
                          <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`בחירה: ${r.business}`} />
                        </label>
                        <strong className="inbox-business" title={r.business}>{r.business}</strong>
                        <strong className="expense-amount">{r.amount}</strong>
                      </div>
                      <div className="inbox-meta">
                        <select name="category" key={r.startCategory} defaultValue={r.startCategory} className="inbox-chip" aria-label={`קטגוריה: ${r.business}`}>
                          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                        {payers.length > 1 && (
                          <select key={r.startPayer} name="paidBy" defaultValue={r.startPayer} className="inbox-chip" aria-label={`מי שילם: ${r.business}`}>
                            {payers.map((p) => <option key={p.email} value={p.email}>{p.label}</option>)}
                          </select>
                        )}
                        {r.known && <small>מוכר מהפעם הקודמת</small>}
                        {r.installment && <small>{r.installment}</small>}
                        {r.duplicate && <small>כנראה כבר נרשם</small>}
                        {r.receipt && <small data-testid="inbox-receipt">{r.receipt}</small>}
                      </div>
                    </div>
                    <div className="inbox-buttons">
                      <button type="submit" formAction={ignoreAction} className="button button-quiet inbox-approve" aria-label={`התעלם: ${r.business}`}>התעלם</button>
                      <button type="submit" className="button inbox-approve" aria-label={`אישור: ${r.business}`}>אישור</button>
                    </div>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {chosen.length > 0 ? (
        <div className="shop-finish inbox-picked" data-testid="inbox-actions" role="region" aria-label="פעולות על המסומנים">
          <div className="inbox-picked-head">
            <p role="status" data-testid="picked-count">{pickedText(chosen.length)}</p>
            <button type="button" className="text-button" onClick={() => setPicked(allPicked ? new Set() : new Set(ids))}>
              {allPicked ? "ניקוי הבחירה" : "בחירת הכול"}
            </button>
          </div>
          <div className="inbox-picked-actions">
            <button type="button" className="button button-quiet" disabled={pending} onClick={() => {
              const list = [...chosen];
              run(() => ignorePickedAction(list));
            }}>
              התעלם ({chosen.length})
            </button>
            <button type="button" className="button" disabled={pending} onClick={() => {
              const list = choices();
              run(() => approvePickedAction(list));
            }}>
              אישור ({chosen.length})
            </button>
          </div>
        </div>
      ) : (
        <div className="shop-finish" data-testid="inbox-actions">
          {knownCount > 0 && (
            <button type="button" className="button button-quiet" disabled={pending} onClick={() => {
              const list = choices(ids);
              run(() => approvePickedAction(list));
            }}>
              אישור הכול ({ids.length})
            </button>
          )}
          <button type="button" className="button" disabled={pending} onClick={() => {
            const list = choices(knownCount > 0 ? knownIds : ids);
            run(() => approvePickedAction(list));
          }}>
            {knownCount > 0 ? `אישור כל המוכרים (${knownCount})` : `אישור הכול (${ids.length})`}
          </button>
        </div>
      )}
    </>
  );
}
