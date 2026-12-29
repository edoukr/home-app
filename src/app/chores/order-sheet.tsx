"use client";

import { useState, useTransition, type FormEvent } from "react";
import { amountLabel, emptyOrderErrors, type OrderStore } from "@/lib/order-day";
import { orderAction } from "./actions";

/** After the order: one amount per store, saved as one expense each. A store with mail receipts can stay empty. */
export function OrderSheet({
  choreId,
  stores,
  onDone,
  onCancel,
}: {
  choreId: string;
  stores: OrderStore[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function send(amounts: Record<string, string>) {
    startTransition(async () => {
      const result = await orderAction(choreId, amounts);
      if (result.ok) onDone();
      else setErrors(result.errors);
    });
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    // Not a form action: React 19 would reset the inputs and lose the typed amount on an error.
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const amounts = Object.fromEntries(stores.map((s) => [s.storeId, String(form.get(`amount-${s.storeId}`) ?? "")]));
    const empty = emptyOrderErrors(stores, amounts);
    if (Object.keys(empty).length > 0) return setErrors(empty);
    send(amounts);
  }

  return (
    <form onSubmit={submit} className="shop-sheet" role="group" aria-label="הוזמן? נרשום את ההוצאה" data-testid="order-sheet">
      <strong>הוזמן? נרשום את ההוצאה</strong>
      {stores.length === 1 && stores[0].storeId !== "" && <small className="chore-sub">{stores[0].title}</small>}
      {stores.map((s) => (
        <label key={s.storeId} className="field">
          <span>{amountLabel(s, stores.length)}</span>
          <input
            name={`amount-${s.storeId}`}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errors[s.storeId]}
          />
          {s.mail && <small className="chore-sub">המייל מהחנות ירשום לבד</small>}
          {errors[s.storeId] && <small className="field-error" role="alert">{errors[s.storeId]}</small>}
        </label>
      ))}
      <div className="sug-actions">
        <button type="submit" className="button" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>
        <button type="button" className="button button-quiet" disabled={pending} onClick={() => send({})}>
          דילוג
        </button>
        <button type="button" className="button button-quiet" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  );
}
