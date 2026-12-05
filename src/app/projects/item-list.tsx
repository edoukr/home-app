"use client";

import { useOptimistic, useState } from "react";
import { sortItemsStable } from "@/lib/projects";
import { ConfirmDelete } from "./confirm-delete";
import { deleteItemAction, toggleItemAction } from "./actions";

export type ItemRowData = {
  id: string;
  projectId: string;
  done: boolean;
  createdAt: string;
  /** Text and price, ready to show. */
  line: string;
  /** Store name, "" for none. */
  store: string;
};

function Row({ item }: { item: ItemRowData }) {
  // The tick shows at once; the server catches up a moment later.
  const [done, setDone] = useOptimistic(item.done);
  return (
    <li data-done={done}>
      <form
        action={async (formData) => {
          setDone(!done);
          await toggleItemAction(formData);
        }}
      >
        <input type="hidden" name="projectId" value={item.projectId} />
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="done" value={String(!done)} />
        <button type="submit" className="todo-check" role="checkbox" aria-checked={done} aria-label={item.line}>
          {done ? "✓" : ""}
        </button>
      </form>
      <span className="todo-text">{item.line}</span>
      {item.store && <small className="todo-store">{item.store}</small>}
      <ConfirmDelete
        compact
        action={deleteItemAction}
        fields={{ projectId: item.projectId, id: item.id }}
        label={`מחיקה: ${item.line}`}
        question="למחוק?"
      />
    </li>
  );
}

/**
 * Open items first, ticked ones at the bottom, but only as of the page load: ticking a row never
 * moves the rows around it, so the next tap lands on the row you meant.
 */
export function ItemList({ items }: { items: ItemRowData[] }) {
  const [seen, setSeen] = useState<ReadonlyMap<string, boolean>>(() => new Map(items.map((i) => [i.id, i.done])));
  if (items.some((i) => !seen.has(i.id))) {
    setSeen(new Map([...seen, ...items.filter((i) => !seen.has(i.id)).map((i): [string, boolean] => [i.id, i.done])]));
  }
  return (
    <ul className="todo-items">
      {sortItemsStable(items, seen).map((i) => <Row key={i.id} item={i} />)}
    </ul>
  );
}
