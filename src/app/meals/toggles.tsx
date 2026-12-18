"use client";

import { useOptimistic, useTransition } from "react";
import { toggleIngredientAction, toggleTaskAction } from "./actions";

/** The ingredient chip (לקנות / נקנה). It flips at once on tap; the server's answer replaces it. */
export function IngredientChip({
  mealId,
  ingKey,
  name,
  buy,
  labelBuy,
  labelHave,
}: {
  mealId: string;
  ingKey: string;
  name: string;
  buy: boolean;
  labelBuy: string;
  labelHave: string;
}) {
  const [, start] = useTransition();
  const [isBuy, setBuy] = useOptimistic(buy);
  const text = isBuy ? labelBuy : labelHave;
  return (
    <button
      type="button"
      className={isBuy ? "inv-chip inv-chip-low" : "inv-chip"}
      data-testid={`ing-${name}`}
      aria-label={`${name}: ${text}`}
      onClick={() =>
        start(async () => {
          setBuy(!isBuy);
          const form = new FormData();
          form.set("mealId", mealId);
          form.set("key", ingKey);
          await toggleIngredientAction(form);
        })
      }
    >
      {text}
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
