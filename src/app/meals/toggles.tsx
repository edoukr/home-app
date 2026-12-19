"use client";

import { useOptimistic, useTransition } from "react";
import { confirmMealListAction, toggleIngredientAction, toggleTaskAction } from "./actions";

/** The tick of an ingredient: ticked = missing, goes on the list at "הוספה לרשימה". It flips at once on tap. */
export function IngredientTick({
  mealId,
  ingKey,
  name,
  buy,
  sub,
}: {
  mealId: string;
  ingKey: string;
  name: string;
  buy: boolean;
  sub: string;
}) {
  const [, start] = useTransition();
  const [isBuy, setBuy] = useOptimistic(buy);
  return (
    <label className="meal-ing-pick">
      <input
        type="checkbox"
        checked={isBuy}
        data-testid={`ing-${name}`}
        aria-label={name}
        onChange={() =>
          start(async () => {
            setBuy(!isBuy);
            const form = new FormData();
            form.set("mealId", mealId);
            form.set("key", ingKey);
            await toggleIngredientAction(form);
          })
        }
      />
      <span className="meal-name">
        {name}
        {sub && <span className="inv-sub" data-testid={`pantry-${name}`}> · {sub}</span>}
      </span>
    </label>
  );
}

/** One full-width button under the section: sends the ticked, missing ingredients to the shopping list. */
export function AddToListButton({ mealId, label }: { mealId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const form = new FormData();
          form.set("mealId", mealId);
          await confirmMealListAction(form);
        })
      }
    >
      {label}
    </button>
  );
}

/** The tick of a prep or house task. It flips at once on tap; the server's answer replaces it. */
export function TaskTick({ mealId, taskId, name, done }: { mealId: string; taskId: string; name: string; done: boolean }) {
  const [, start] = useTransition();
  const [isDone, setDone] = useOptimistic(done);
  return (
    <button
      type="button"
      className="chore-done"
      aria-pressed={isDone}
      aria-label={`סימון כבוצע: ${name}`}
      onClick={() =>
        start(async () => {
          setDone(!isDone);
          const form = new FormData();
          form.set("mealId", mealId);
          form.set("taskId", taskId);
          form.set("done", isDone ? "1" : "0");
          await toggleTaskAction(form);
        })
      }
    >
      {isDone ? "✓" : ""}
    </button>
  );
}
