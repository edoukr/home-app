"use client";

import { useActionState } from "react";
import { MAX_ITEM_LENGTH } from "@/lib/projects";
import { addCostAction, type CostFormState } from "./actions";

/** Inline add for a cost entered on the project: what it was and how much. */
export function CostAdd({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<CostFormState, FormData>(addCostAction, {});
  const e = state.errors ?? {};
  return (
    <form action={action} className="proj-add proj-add-cost" key={JSON.stringify(state.values ?? {})}>
      <input type="hidden" name="projectId" value={projectId} />
      <input
        name="text"
        defaultValue={state.values?.text}
        required
        maxLength={MAX_ITEM_LENGTH}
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
      {(e.text || e.amount) && <small className="field-error" role="alert">{e.text ?? e.amount}</small>}
    </form>
  );
}
