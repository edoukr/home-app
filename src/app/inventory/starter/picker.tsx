"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { STARTER_IN_PANTRY, starterButtonText, starterStateText, type StarterGroup } from "@/lib/starter-pantry";
import { addStarterAction } from "../actions";

/** Off while saving, so a double tap adds once. */
function Submit({ off, label }: { off: boolean; label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="button" disabled={off || pending}>{pending ? "מוסיף…" : label}</button>;
}

/** The basics by aisle, nothing ticked. A ticked item is "יש לנו" until you switch it to "חסר". */
export function StarterPicker({ groups, inPantry = [] }: { groups: StarterGroup[]; inPantry?: string[] }) {
  const allIn = groups.every((g) => g.items.every((i) => inPantry.includes(i.name)));
  const [picked, setPicked] = useState<string[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  const flip = (name: string) => setMissing((m) => (m.includes(name) ? m.filter((n) => n !== name) : [...m, name]));
  return (
    <form action={addStarterAction} className="starter">
      {groups.map((g) => (
        <fieldset key={g.category} className="starter-group">
          <legend>{g.category}</legend>
          <ul>
            {g.items.map((i) => {
              if (inPantry.includes(i.name)) {
                return (
                  <li key={i.name} className="starter-row">
                    <label className="starter-item">
                      <input type="checkbox" checked disabled readOnly />
                      <span>{i.name}</span>
                    </label>
                    <span className="starter-state starter-in-pantry">{STARTER_IN_PANTRY}</span>
                  </li>
                );
              }
              const isMissing = missing.includes(i.name);
              return (
                <li key={i.name} className="starter-row">
                  <label className="starter-item">
                    <input type="checkbox" name="name" value={i.name} checked={picked.includes(i.name)} onChange={() => toggle(i.name)} />
                    <span>{i.name}</span>
                  </label>
                  {picked.includes(i.name) && (
                    <>
                      <button type="button" className="starter-state" aria-pressed={isMissing} aria-label={i.name + ": " + starterStateText(isMissing)} onClick={() => flip(i.name)}>
                        {starterStateText(isMissing)}
                      </button>
                      {isMissing && <input type="hidden" name="missing" value={i.name} />}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
      <div className="starter-bar">
        <Submit off={allIn || picked.length === 0} label={starterButtonText(picked.length, allIn)} />
      </div>
    </form>
  );
}
