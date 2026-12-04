"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { guessCategory } from "@/lib/inventory-category";
import { saveItem, type ItemFormState } from "./actions";

export type ItemValues = {
  name: string;
  place: string;
  category: string;
  amount: string;
  unit: string;
  want: string;
  /** "yes" or "no". */
  counted: string;
  store: string;
  price: string;
};

export function ItemForm({ places, categories, units, countedUnits, initial, id }: { places: readonly string[]; categories: readonly string[]; units: readonly string[]; countedUnits: readonly string[]; initial: ItemValues; id?: string }) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(saveItem, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  const [category, setCategory] = useState(v.category);
  // Adding: follow the name until the user picks a category by hand.
  const [picked, setPicked] = useState(!!id);
  const [unit, setUnit] = useState(v.unit);
  const [counted, setCounted] = useState(v.counted === "yes");
  // Adding: counting follows the unit until the user chooses.
  const [countedPicked, setCountedPicked] = useState(!!id);
  const guess = (name: string) => {
    const g = guessCategory(name);
    if (!picked && g) setCategory(g);
  };

  return (
    <form action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}

      <label className="field">
        <span>שם</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={80} aria-invalid={!!e.name} onChange={(ev) => guess(ev.target.value)} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <fieldset className="field">
        <legend>קטגוריה</legend>
        <div className="chips">
          {categories.map((c) => (
            <label key={c} className="chip">
              <input
                type="radio"
                name="category"
                value={c}
                checked={category === c}
                onChange={() => {
                  setCategory(c);
                  setPicked(true);
                }}
                required
              />
              <span>{c}</span>
            </label>
          ))}
        </div>
        {e.category && <small className="field-error" role="alert">{e.category}</small>}
      </fieldset>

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
              <input
                type="radio"
                name="unit"
                value={u}
                checked={unit === u}
                onChange={() => {
                  setUnit(u);
                  if (!countedPicked) setCounted(countedUnits.includes(u));
                }}
                required
              />
              <span>{u}</span>
            </label>
          ))}
        </div>
        {e.unit && <small className="field-error" role="alert">{e.unit}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>לספור כמויות?</legend>
        <div className="chips">
          {[["yes", "כן"], ["no", "לא, רק יש / נגמר"]].map(([value, label]) => (
            <label key={value} className="chip">
              <input
                type="radio"
                name="counted"
                value={value}
                checked={counted === (value === "yes")}
                onChange={() => {
                  setCounted(value === "yes");
                  setCountedPicked(true);
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {e.counted && <small className="field-error" role="alert">{e.counted}</small>}
      </fieldset>

      {counted && (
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
      )}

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
