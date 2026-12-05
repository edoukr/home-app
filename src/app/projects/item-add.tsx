"use client";

import { useActionState, useState } from "react";
import { MAX_ITEM_LENGTH } from "@/lib/projects";
import { addItemAction, type ItemFormState } from "./actions";

/** Inline add for one list: a task (text) or a to-buy item (text + optional price). */
export function ItemAdd({ projectId, kind, stores = [], defaultStore = "", resetKey = "" }: { projectId: string; kind: "task" | "buy"; stores?: readonly { id: string; name: string }[]; /** Name of the project-default store. */ defaultStore?: string; /** Changes when something else on the page changed; hides a stale error. */ resetKey?: string }) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(addItemAction, {});
  const [seen, setSeen] = useState({ state, resetKey, dismissed: false });
  if (seen.state !== state) setSeen({ state, resetKey, dismissed: false });
  const stale = seen.state === state && (seen.dismissed || seen.resetKey !== resetKey);
  const e = stale ? {} : (state.errors ?? {});
  const dismiss = () => { if (!seen.dismissed) setSeen({ ...seen, dismissed: true }); };
  const buy = kind === "buy";
  const [full, setFull] = useState(false);
  return (
    <form action={action} className="proj-add" onChange={dismiss} key={JSON.stringify(state.values ?? {})}>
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
        <select name="storeId" defaultValue={state.values?.storeId ?? ""} aria-label="איפה קונים (לא חובה)" className="proj-store">
          <option value="">{defaultStore ? `ברירת מחדל: ${defaultStore}` : "בלי חנות"}</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      <button type="submit" disabled={pending}>הוספה</button>
      {full && !e.text && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_ITEM_LENGTH} תווים</small>}
      {(e.text || e.price) &&<small className="field-error" role="alert">{e.text ?? e.price}</small>}
    </form>
  );
}
