"use client";

import Link from "next/link";
import { BackLink } from "@/app/back-link";
import { OpenTimer } from "@/app/open-timer";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { guessCategory } from "@/lib/inventory-category";
import { duplicateText, suggestPlace } from "@/lib/inventory-add";
import { useSaveExit } from "@/app/use-save-exit";
import { useFieldErrors } from "@/app/use-field-errors";
import { saveItem, type ItemFormState } from "./actions";

export type ItemValues = {
  name: string;
  place: string;
  category: string;
  amount: string;
  unit: string;
  want: string;
  /** "צריך". */
  min: string;
  /** "yes" or "no". */
  counted: string;
  /** Store id, "" for the default of the category. */
  storeId: string;
  price: string;
  note: string;
};

export function ItemForm({ places, categories, units, countedUnits, initial, id, from, stores, defaults, oldStore = "", lastPlace = null, oneOff = "", added = "" }: { /** Name of the item just added: shown until the next save or a new name. */ added?: string; /** The list line this item replaces. */ oneOff?: string; places: readonly string[]; categories: readonly string[]; units: readonly string[]; countedUnits: readonly string[]; initial: ItemValues; id?: string; from?: string | null; stores: readonly { id: string; name: string }[]; /** Category -> name of its default store. */ defaults: Record<string, string>; /** Old free-text store that matches no store. */ oldStore?: string; /** Place of the last item added. */ lastPlace?: string | null }) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(saveItem, {});
  useSaveExit(state.done);
  const v = state.values ?? initial;
  const { e, onChange: clearOnChange, edited } = useFieldErrors(state, state.errors);
  const [addedGone, setAddedGone] = useState(false);
  const [category, setCategory] = useState(v.category || "אחר");
  const [catOpen, setCatOpen] = useState(false);
  // Adding: follow the name until the user picks a category by hand.
  const [picked, setPicked] = useState(!!id);
  const [storeId, setStoreId] = useState(v.storeId);
  const [unit, setUnit] = useState(v.unit);
  const [counted, setCounted] = useState(v.counted === "yes");
  // Adding: counting follows the unit until the user chooses.
  const [countedPicked, setCountedPicked] = useState(!!id);
  const [place, setPlace] = useState(v.place);
  // Adding: the place follows the category until the user picks one.
  const [placePicked, setPlacePicked] = useState(!!id);
  const follow = (c: string) => {
    setCategory(c);
    if (!placePicked) setPlace(suggestPlace(c, lastPlace));
  };
  const guess = (name: string) => {
    const g = guessCategory(name);
    if (!picked && g) follow(g);
  };
  // Submit by hand: a function `action` makes React 19 reset the form after it returns, which put
  // the chips back to their first render while the state still held the pick (#1022).
  const submit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setAddedGone(true);
    const data = new FormData(ev.currentTarget, (ev.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  };
  const moreErrors = (["unit", "counted", "amount", "want", "min", "storeId", "price", "note"] as const).some((k) => e[k]);

  return (
    <form onSubmit={submit} onChange={clearOnChange} noValidate className="expense-form">
      {added && !addedGone && <p className="field-hint" role="status" data-testid="added">נוסף: {added}</p>}
      {!id && <OpenTimer />}
      {state.gone && (
        <div className="confirm" role="alert" data-testid="gone">
          <p><strong>הפריט נמחק בינתיים</strong></p>
          <button className="button" type="submit" name="asNew" value="1" disabled={pending}>
            להוסיף אותו מחדש
          </button>
        </div>
      )}
      {id && <input type="hidden" name="id" value={id} />}
      {from && <input type="hidden" name="from" value={from} />}
      {oneOff && <input type="hidden" name="oneOff" value={oneOff} />}

      <label className="field">
        <span>שם</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required aria-invalid={!!e.name} onChange={(ev) => { setAddedGone(true); guess(ev.target.value); }} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
        {state.duplicate && !edited("name") && (
          <small className="field-error" role="alert" data-testid="duplicate">
            {duplicateText(state.duplicate.name)}{" "}
            <Link href={`/inventory/${state.duplicate.id}${from ? `?from=${encodeURIComponent(from)}` : ""}`} className="text-button">לפתיחת הפריט</Link>
          </small>
        )}
      </label>

      {/* One row, not a wall of chips: "קטגוריה: X" opens the list. The radios stay in the form when it is closed. */}
      <div className="field" role="group" aria-label="קטגוריה">
        <details className="more cat-row" open={catOpen || !!e.category} onToggle={(ev) => setCatOpen(ev.currentTarget.open)}>
          <summary>קטגוריה: {category}</summary>
          <div className="chips">
            {categories.map((c) => (
              <label key={c} className="chip">
                <input
                  type="radio"
                  name="category"
                  value={c}
                  checked={category === c}
                  onChange={() => {
                    follow(c);
                    setPicked(true);
                    setCatOpen(false);
                  }}
                  required
                />
                <span>{c}</span>
              </label>
            ))}
          </div>
        </details>
        {e.category && <small className="field-error" role="alert">{e.category}</small>}
      </div>

      <fieldset className="field">
        <legend>מקום</legend>
        <div className="chips">
          {places.map((p) => (
            <label key={p} className="chip">
              <input type="radio" name="place" value={p} checked={place === p} onChange={() => { setPlace(p); setPlacePicked(true); }} required />
              <span>{p}</span>
            </label>
          ))}
        </div>
        {e.place && <small className="field-error" role="alert">{e.place}</small>}
      </fieldset>

      <details className="more" open={!!id || moreErrors}>
        <summary>עוד פרטים</summary>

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
        <>
          <label className="field">
            <span>יש עכשיו</span>
            <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={v.amount} required aria-invalid={!!e.amount} />
            {e.amount && <small className="field-error" role="alert">{e.amount}</small>}
          </label>
          <div className="field-row">
            <label className="field">
              <span>צריך</span>
              <input name="min" inputMode="decimal" autoComplete="off" defaultValue={v.min} aria-invalid={!!e.min} aria-describedby="min-hint" />
              {e.min && <small className="field-error" role="alert">{e.min}</small>}
            </label>
            <label className="field">
              <span>משלימים עד</span>
              <input name="want" inputMode="decimal" autoComplete="off" defaultValue={v.want} aria-invalid={!!e.want} />
              {e.want && <small className="field-error" role="alert">{e.want}</small>}
            </label>
          </div>
          <small className="field-hint" id="min-hint">פחות מ״צריך״ נכנס לרשימת הקניות, וקונים עד ״משלימים עד״.</small>
        </>
      )}

      <fieldset className="field">
        <legend>איפה קונים (לא חובה)</legend>
        <div className="chips">
          <label className="chip">
            <input type="radio" name="storeId" value="" checked={storeId === ""} onChange={() => setStoreId("")} />
            <span>לפי קטגוריה</span>
          </label>
          {stores.map((s) => (
            <label key={s.id} className="chip">
              <input type="radio" name="storeId" value={s.id} checked={storeId === s.id} onChange={() => setStoreId(s.id)} />
              <span>{s.name}</span>
            </label>
          ))}
        </div>
        {storeId === "" && defaults[category] && <small className="field-hint">ברירת מחדל לפי קטגוריה: {defaults[category]}</small>}
        {oldStore && <small className="field-hint">הערה ישנה: {oldStore}</small>}
        {stores.length === 0 && <Link href="/settings/stores/new" className="text-button">הוספת מקום קנייה</Link>}
      </fieldset>

      <label className="field">
        <span>הערה (מותג, אחוזים… לא חובה)</span>
        <input name="note" defaultValue={v.note} autoComplete="off" maxLength={60} aria-invalid={!!e.note} />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <label className="field">
        <span>מחיר (₪, לא חובה)</span>
        <input name="price" inputMode="decimal" autoComplete="off" defaultValue={v.price} aria-invalid={!!e.price} />
        {e.price && <small className="field-error" role="alert">{e.price}</small>}
      </label>
      </details>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href="/inventory" from={from} label="ביטול" className="text-button" />
    </form>
  );
}
