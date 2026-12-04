"use client";

import { useActionState } from "react";
import { addItemAction, type ItemFormState } from "./actions";

/** Inline add for one list: a task (text) or a to-buy item (text + optional price). */
export function ItemAdd({ projectId, kind }: { projectId: string; kind: "task" | "buy" }) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(addItemAction, {});
  const e = state.errors ?? {};
  const buy = kind === "buy";
  return (
    <form action={action} className="proj-add" key={JSON.stringify(state.values ?? {})}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="kind" value={kind} />
      <input
        name="text"
        defaultValue={state.values?.text}
        required
        maxLength={120}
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
      <button type="submit" disabled={pending}>הוספה</button>
      {(e.text || e.price) && <small className="field-error" role="alert">{e.text ?? e.price}</small>}
    </form>
  );
}
