"use client";

import { useActionState, useState, useTransition } from "react";
import { MAX_ITEM_LENGTH } from "@/lib/projects";
import { addItemAction, type ItemFormState } from "./actions";
import { StoreSelect, type StoreOption } from "./store-select";

/**
 * Inline add for one list: a task (text) or a to-buy item (text, then price, store and הוספה on a second line).
 * The store you picked stays for the next item.
 */
export function ItemAdd({ projectId, kind, stores = [], defaultStore = "", resetKey = "", onOptimisticAdd }: { projectId: string; kind: "task" | "buy"; stores?: readonly StoreOption[]; /** Name of the project-default store. */ defaultStore?: string; /** Changes when something else on the page changed; hides a stale error. */ resetKey?: string; /** Called with the typed text and price when the form is sent, to show the row at once. */ onOptimisticAdd?: (text: string, price: string) => void }) {
  const [state, action] = useActionState<ItemFormState, FormData>(addItemAction, {});
  const [, startTransition] = useTransition();
  const [seen, setSeen] = useState({ state, resetKey, dismissed: false });
  if (seen.state !== state) setSeen({ state, resetKey, dismissed: false });
  const stale = seen.state === state && (seen.dismissed || seen.resetKey !== resetKey);
  const e = stale ? {} : (state.errors ?? {});
  const dismiss = () => { if (!seen.dismissed) setSeen({ ...seen, dismissed: true }); };
  const buy = kind === "buy";
  const [full, setFull] = useState(false);
  // The form resets after each add; the select is rebuilt with the last store, so it stays.
  const [store, setStore] = useState("");
  return (
    <form
      onSubmit={(ev) => {
        // Not `action=`: React would clear the fields when the server answers, wiping what was typed for the next item.
        ev.preventDefault();
        const form = ev.currentTarget;
        const data = new FormData(form);
        form.reset();
        setFull(false);
        startTransition(() => {
          onOptimisticAdd?.(String(data.get("text") ?? ""), String(data.get("price") ?? ""));
          action(data);
        });
      }}
      className={buy ? "proj-add proj-add-buy" : "proj-add"} onChange={dismiss} key={JSON.stringify(state.values ?? {})}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="kind" value={kind} />
      <input
        name="text"
        defaultValue={state.values?.text}
        required
        maxLength={MAX_ITEM_LENGTH}
        onInput={(ev) => setFull(ev.currentTarget.value.length >= MAX_ITEM_LENGTH)}
        placeholder={buy ? "מה לקנות?" : "מה צריך לעשות?"}
        aria-label={buy ? "פריט לקנייה" : "משימה חדשה"}
        aria-invalid={!!e.text}
        autoComplete="off"
        className="proj-text"
      />
      {buy && (
        <input
          name="price"
          defaultValue={state.values?.price}
          inputMode="decimal"
          placeholder="₪"
          aria-label="מחיר (₪, לא חובה)"
          aria-invalid={!!e.price}
          autoComplete="off"
          className="proj-price"
        />
      )}
      {buy && stores.length > 0 && (
        <StoreSelect key={store} stores={stores} defaultStore={defaultStore} defaultValue={store} onChange={setStore} />
      )}
      <button type="submit">הוספה</button>
      {full && !e.text && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_ITEM_LENGTH} תווים</small>}
      {(e.text || e.price) && <small className="field-error" role="alert">{e.text ?? e.price}</small>}
    </form>
  );
}
