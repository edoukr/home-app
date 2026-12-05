"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { matchesSearch } from "@/lib/inventory-search";
import { addLineAction } from "./shopping/actions";
import { ItemRow, type RowData } from "./item-row";

export type RowGroup = { key: string; rows: RowData[] };

/** The search box and the grouped list. Typing filters by name; empty keeps the groups. */
export function ItemGroups({ groups }: { groups: RowGroup[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const typed = query.trim();
  const shown = groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => matchesSearch(r.name, query)) }))
    .filter((g) => g.rows.length > 0);
  return (
    <>
      <div className="inv-search">
        <input type="search" aria-label="חיפוש במלאי" placeholder="חיפוש במלאי" value={query} onChange={(e) => {
          setQuery(e.target.value);
          setStatus("");
        }} autoComplete="off" />
      </div>
      {shown.length === 0 && (
        <div className="empty" data-testid="no-match">
          <p>לא נמצא פריט בשם הזה</p>
          {typed && (
            <div className="sug-actions">
              <button
                type="button"
                className="button"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await addLineAction(typed);
                    setStatus(result.ok ? "נוסף לרשימה" : result.error);
                  })
                }
              >
                הוספה לרשימת הקניות: {typed}
              </button>
              <Link className="button button-quiet" href={`/inventory/new?name=${encodeURIComponent(typed)}&from=${encodeURIComponent("/inventory")}`}>
                פריט חדש במלאי: {typed} ←
              </Link>
            </div>
          )}
          {status && <p role="status" data-testid="add-status">{status}</p>}
        </div>
      )}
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
