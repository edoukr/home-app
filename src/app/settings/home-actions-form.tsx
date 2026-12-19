"use client";

import { useOptimistic, useState, useTransition } from "react";
import { HOME_ACTIONS, type HomeAction } from "@/lib/home-actions";
import { saveLabel } from "@/lib/save-status";
import { Switch } from "../smart-home/rows";
import { saveHomeHiddenAction } from "./actions";

/**
 * "במסך הבית שלי": which quick buttons this person sees under the floor plan. One switch row each;
 * a tap on the row turns it at once and saves the whole list, so fast taps all count. "נשמר" shows
 * on the row that changed.
 */
export function HomeActionsForm({ hidden }: { hidden: HomeAction[] }) {
  const [shownHidden, setShownHidden] = useOptimistic(hidden);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [last, setLast] = useState<HomeAction | null>(null);
  const label = saveLabel({ pending, saved });
  return (
    <ul className="manage-list" data-testid="home-actions-form">
      {HOME_ACTIONS.map((a) => {
        const shown = !shownHidden.includes(a.key);
        const toggle = () => {
          const next = shown ? [...shownHidden, a.key] : shownHidden.filter((k) => k !== a.key);
          setSaved(false);
          setLast(a.key);
          startTransition(async () => {
            setShownHidden(next);
            await saveHomeHiddenAction(next);
            setSaved(true);
          });
        };
        return (
          <li key={a.key}>
            <div className="manage-row" onClick={toggle}>
              <span className="manage-main">
                <strong>{a.label}</strong>
                {last === a.key && (
                  <span role="status" data-testid="home-actions-status">{label}</span>
                )}
              </span>
              {/* The click bubbles to the row, which toggles once. */}
              <Switch on={shown} label={a.label} onChange={() => {}} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
