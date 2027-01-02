"use client";

import { useActionState, useState } from "react";
import { MAX_ITEM_LENGTH } from "@/lib/projects";
import { addCostAction, type CostFormState } from "./actions";

/** Inline add for a cost entered on the project: what it was and how much. */
export function CostAdd({ projectId, resetKey = "" }: { projectId: string; /** Changes when something else on the page changed; hides a stale error. */ resetKey?: string }) {
  const [state, action, pending] = useActionState<CostFormState, FormData>(addCostAction, {});
  const [full, setFull] = useState(false);
  const [seen, setSeen] = useState({ state, resetKey, dismissed: false });
  if (seen.state !== state) setSeen({ state, resetKey, dismissed: false });
  const stale = seen.state === state && (seen.dismissed || seen.resetKey !== resetKey);
  const e = stale ? {} : (state.errors ?? {});
  const dismiss = () => { if (!seen.dismissed) setSeen({ ...seen, dismissed: true }); };
  return (
    <form action={action} className="proj-add proj-add-cost" onChange={dismiss} onSubmit={() => setFull(false)} key={JSON.stringify(state.values ?? {})}>
      <input type="hidden" name="projectId" value={projectId} />
      <input
        name="text"
        defaultValue={state.values?.text}
        required
        maxLength={MAX_ITEM_LENGTH}
        onInput={(ev) => setFull(ev.currentTarget.value.length >= MAX_ITEM_LENGTH)}
        placeholder="על מה שילמנו?"
        aria-label="תיאור העלות"
        aria-invalid={!!e.text}
        autoComplete="off"
        className="proj-text"
      />
      <input
        name="amount"
        defaultValue={state.values?.amount}
        required
        inputMode="decimal"
        placeholder="₪"
        aria-label="סכום (₪)"
        aria-invalid={!!e.amount}
        autoComplete="off"
        className="proj-price"
      />
      <button type="submit" disabled={pending}>הוספה</button>
      {full && !e.text && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_ITEM_LENGTH} תווים</small>}
      {(e.text || e.amount) && <small className="field-error" role="alert">{e.text ?? e.amount}</small>}
    </form>
  );
}
