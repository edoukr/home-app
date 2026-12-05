"use client";

import { useState } from "react";
import { starterButtonText, type StarterGroup } from "@/lib/starter-pantry";
import { addStarterAction } from "../actions";

/** The basics by aisle, nothing ticked. One button adds what is ticked. */
export function StarterPicker({ groups }: { groups: StarterGroup[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  return (
    <form action={addStarterAction} className="starter">
      {groups.map((g) => (
        <fieldset key={g.category} className="starter-group">
          <legend>{g.category}</legend>
          <ul>
            {g.items.map((i) => (
              <li key={i.name}>
                <label className="starter-item">
                  <input type="checkbox" name="name" value={i.name} checked={picked.includes(i.name)} onChange={() => toggle(i.name)} />
                  <span>{i.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      <div className="starter-bar">
        <button type="submit" className="button" disabled={picked.length === 0}>{starterButtonText(picked.length)}</button>
      </div>
    </form>
  );
}
