"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveItem, type ItemFormState } from "./actions";

export type ItemValues = {
  name: string;
  place: string;
  amount: string;
  unit: string;
  want: string;
  store: string;
  price: string;
};

export function ItemForm({ places, units, initial, id }: { places: readonly string[]; units: readonly string[]; initial: ItemValues; id?: string }) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(saveItem, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}

      <label className="field">
        <span>שם</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={80} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <fieldset className="field">
        <legend>מקום</legend>
        <div className="chips">
          {places.map((p) => (
            <label key={p} className="chip">
              <input type="radio" name="place" value={p} defaultChecked={v.place === p} required />
              <span>{p}</span>
            </label>
          ))}
        </div>
        {e.place && <small className="field-error" role="alert">{e.place}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>יחידה</legend>
        <div className="chips">
          {units.map((u) => (
            <label key={u} className="chip">
              <input type="radio" name="unit" value={u} defaultChecked={v.unit === u} required />
              <span>{u}</span>
            </label>
          ))}
        </div>
        {e.unit && <small className="field-error" role="alert">{e.unit}</small>}
      </fieldset>

      <div className="field-row">
        <label className="field">
          <span>כמות</span>
          <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={v.amount} required aria-invalid={!!e.amount} />
          {e.amount && <small className="field-error" role="alert">{e.amount}</small>}
        </label>
        <label className="field">
          <span>כמה צריך שיהיה בבית</span>
          <input name="want" inputMode="decimal" autoComplete="off" defaultValue={v.want} aria-invalid={!!e.want} />
          {e.want && <small className="field-error" role="alert">{e.want}</small>}
        </label>
      </div>

      <label className="field">
        <span>איפה קונים (לא חובה)</span>
        <input name="store" defaultValue={v.store} autoComplete="off" maxLength={80} aria-invalid={!!e.store} />
        {e.store && <small className="field-error" role="alert">{e.store}</small>}
      </label>

      <label className="field">
        <span>מחיר (₪, לא חובה)</span>
        <input name="price" inputMode="decimal" autoComplete="off" defaultValue={v.price} aria-invalid={!!e.price} />
        {e.price && <small className="field-error" role="alert">{e.price}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <Link href="/inventory" className="text-button">ביטול</Link>
    </form>
  );
}
