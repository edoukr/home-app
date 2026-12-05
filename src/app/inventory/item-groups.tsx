"use client";

import { useState } from "react";
import { matchesSearch } from "@/lib/inventory-search";
import { ItemRow, type RowData } from "./item-row";

export type RowGroup = { key: string; rows: RowData[] };

/** The search box and the grouped list. Typing filters by name; empty keeps the groups. */
export function ItemGroups({ groups }: { groups: RowGroup[] }) {
  const [query, setQuery] = useState("");
  const shown = groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => matchesSearch(r.name, query)) }))
    .filter((g) => g.rows.length > 0);
  return (
    <>
      <div className="inv-search">
        <input type="search" aria-label="חיפוש במלאי" placeholder="חיפוש במלאי" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      </div>
      {shown.length === 0 && <p className="empty" data-testid="no-match">לא נמצא פריט בשם הזה</p>}
      {shown.map((g) => (
        <section key={g.key} aria-labelledby={`group-${g.key}`}>
          <h2 id={`group-${g.key}`} className="section-title">{g.key} ({g.rows.length})</h2>
          <ul className="inv-list">
            {g.rows.map((r) => <ItemRow key={r.id} item={r} />)}
          </ul>
        </section>
      ))}
    </>
  );
}
