"use client";

import { useActionState, useState } from "react";
import { addTaskAction, type TaskFormState } from "./actions";
import { WHEN_LABELS, WHENS, type Group, type When } from "@/lib/meal-tasks";

/** Add one prep or house task. The server's Hebrew error shows under the field. */
export function TaskForm({ mealId, group, title, whenDefault }: { mealId: string; group: Group; title: string; whenDefault: When }) {
  const [name, setName] = useState("");
  const [state, action, pending] = useActionState<TaskFormState, FormData>(async (prev, fd) => {
    const next = await addTaskAction(prev, fd);
    if (!next.error) setName("");
    return next;
  }, {});
  return (
    <form action={action} className="expense-form" noValidate aria-label={`${title}: משימה חדשה`}>
      <input type="hidden" name="mealId" value={mealId} />
      <input type="hidden" name="group" value={group} />
      <label className="field">
        <span>משימה</span>
        <input name="name" autoComplete="off" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!state.error} />
      </label>
      {state.error && <small className="field-error" role="alert">{state.error}</small>}
      <label className="field">
        <span>מתי</span>
        <select name="when" defaultValue={whenDefault}>
          {WHENS.map((w) => <option key={w} value={w}>{WHEN_LABELS[w]}</option>)}
        </select>
      </label>
      <button type="submit" className="button button-quiet" disabled={pending}>הוספה</button>
    </form>
  );
}
