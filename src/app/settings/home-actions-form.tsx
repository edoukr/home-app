"use client";

import { useOptimistic, useState, useTransition } from "react";
import { HOME_ACTIONS, type HomeAction } from "@/lib/home-actions";
import { saveHomeHiddenAction } from "./actions";

/**
 * "מסך הבית": which quick buttons this person sees under the floor plan. A tap turns the chip at
 * once and saves the whole list, so fast taps all count; "נשמר" says when it reached the server.
 */
export function HomeActionsForm({ hidden }: { hidden: HomeAction[] }) {
  const [shownHidden, setShownHidden] = useOptimistic(hidden);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <div className="chips" role="group" aria-label="כפתורים במסך הבית" data-testid="home-actions-form">
        {HOME_ACTIONS.map((a) => {
          const shown = !shownHidden.includes(a.key);
          return (
            <button
              key={a.key}
              type="button"
              className="chip-btn"
              aria-pressed={shown}
              onClick={() => {
                const next = shown ? [...shownHidden, a.key] : shownHidden.filter((k) => k !== a.key);
                setSaved(false);
                startTransition(async () => {
                  setShownHidden(next);
                  await saveHomeHiddenAction(next);
                  setSaved(true);
                });
              }}
            >
              {a.label}
            </button>
          );
        })}
      </div>
      <p className="copy-status" role="status" data-testid="home-actions-status">
        {pending ? "שומר…" : saved ? "נשמר" : ""}
      </p>
    </>
  );
}
