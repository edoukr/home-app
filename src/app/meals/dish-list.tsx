"use client";

import { useActionState, useEffect, useState } from "react";
import type { Dish } from "@/lib/meals";
import { removeDishAction, undoRemoveDishAction, updateDishAction, type DishEditState } from "./actions";
import { UndoToast } from "./undo-toast";

/** A dish opened for editing: name and ingredients (one per line). Saves in place. */
function DishEdit({ mealId, dish, onClose }: { mealId: string; dish: Dish; onClose: () => void }) {
  const [state, action, pending] = useActionState<DishEditState, FormData>(updateDishAction, {});
  useEffect(() => {
    if (state.saved) onClose();
  }, [state.saved, onClose]);
  return (
    <form action={action} noValidate className="expense-form" aria-label={`עריכת המנה ${dish.name}`}>
      <input type="hidden" name="mealId" value={mealId} />
      <input type="hidden" name="dishId" value={dish.id} />
      <label className="field">
        <span>שם המנה</span>
        <input name="name" defaultValue={dish.name} autoComplete="off" required maxLength={80} aria-invalid={!!state.error} />
      </label>
      <label className="field">
        <span>מרכיבים</span>
        <textarea name="ingredients" rows={4} defaultValue={dish.ingredients.join("\n")} />
      </label>
      {state.error && <small className="field-error" role="alert">{state.error}</small>}
      <button className="button" type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>
      <button className="text-button" type="button" onClick={onClose}>ביטול</button>
    </form>
  );
}

/**
 * The dishes of a meal. A tap on a dish opens it for editing right there. "הסרה" removes it with the
 * dark toast "ביטול" for a few seconds, as in the pantry.
 */
export function DishList({ mealId, dishes, seconds }: { mealId: string; dishes: Dish[]; seconds: number }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undoId: string } | null>(null);
  const stop = () => setEditing(null);
  return (
    <>
      {dishes.length > 0 && (
        <ul className="inv-list" data-testid="dishes">
          {dishes.map((d) => (
            <li key={d.id} className="meal-dish">
              {editing === d.id ? (
                <DishEdit mealId={mealId} dish={d} onClose={stop} />
              ) : (
                <>
                  <div className="meal-dish-head">
                    <h3>
                      <button type="button" className="dish-tap" onClick={() => setEditing(d.id)}>{d.name}</button>
                    </h3>
                    <button
                      type="button"
                      className="text-button text-button-danger"
                      aria-label={`הסרת המנה ${d.name}`}
                      onClick={async () => {
                        const offer = await removeDishAction(mealId, d.id);
                        if (offer) setToast(offer);
                      }}
                    >
                      הסרה
                    </button>
                  </div>
                  {d.ingredients.length > 0 && (
                    <p className="meal-ingredients">
                      <button type="button" className="dish-tap" onClick={() => setEditing(d.id)}>{d.ingredients.map((ing, i) => (
                        <span key={i}>
                          <bdi className="ingredient-part" data-testid="ingredient-part">{ing}</bdi>
                          {i < d.ingredients.length - 1 ? " · " : ""}
                        </span>
                      ))}</button>
                    </p>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {toast && (
        <UndoToast
          key={toast.undoId}
          text={toast.text}
          seconds={seconds}
          testId="dish-toast"
          onUndo={() => undoRemoveDishAction(toast.undoId)}
          onClose={() => setToast(null)}
        />
      )}
    </>
  );
}
