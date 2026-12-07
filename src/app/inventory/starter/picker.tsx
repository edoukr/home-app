"use client";

import { useState } from "react";
import { starterButtonText, starterStateText, type StarterGroup } from "@/lib/starter-pantry";
import { addStarterAction } from "../actions";

/** The basics by aisle, nothing ticked. A ticked item is "יש לנו" until you switch it to "חסר". */
export function StarterPicker({ groups }: { groups: StarterGroup[] }) {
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
        <button type="submit" className="button" disabled={picked.length === 0}>{starterButtonText(picked.length)}</button>
      </div>
    </form>
  );
}
