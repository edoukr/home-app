"use client";

import Link from "next/link";
import { useState } from "react";
import { withFrom } from "@/lib/nav";
import { stableGroups, type ChoreRow } from "@/lib/chores";
import { ChoreBar } from "../chore-bar";
import { useDone } from "../use-done";

export type ListGroup = { title: string; rows: ChoreRow[] };

/** `doneIds`: ids of the chores done today. */
export function AllList({ groups, done: doneIds }: { groups: ListGroup[]; done: string[] }) {
  const { overrides, done, undone, toastView } = useDone();
  // Order is set when the page opens. A tap changes the row, never where it sits, until you leave.
  // The server may add or drop chores meanwhile (the other phone): this component stays mounted, so the toast stays.
  const idGroups = groups.map((g) => ({ title: g.title, ids: g.rows.map((r) => r.id) }));
  const [order, setOrder] = useState(idGroups);
  const nextOrder = stableGroups(order, idGroups);
  if (JSON.stringify(nextOrder) !== JSON.stringify(order)) setOrder(nextOrder);
  const rows = new Map(groups.flatMap((g) => g.rows.map((r) => [r.id, r] as const)));
  return (
    <>
      {nextOrder.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="section-title">{g.title}</h2>
          <ul className="chore-rows chore-list">
            {g.ids.flatMap((id) => {
              const r = rows.get(id);
              if (!r) return [];
              const isDone = overrides[r.id] ?? doneIds.includes(r.id);
              return (
                <li key={r.id} className="chore-row" data-testid="chore-row" data-chore-id={r.id} data-done={isDone}>
                  <Link href={withFrom(`/chores/${r.id}/edit`, "/chores/all")} prefetch={false} className="chore-info">
                    <span className="chore-name">{r.name}</span>
                    {isDone ? (
                      <small className="chore-sub" data-testid="done-line">היום</small>
                    ) : (
                      r.sub && <small className="chore-sub">{r.sub}</small>
                    )}
                    {!isDone && <ChoreBar tone={r.tone} fill={r.fill} fixed={r.fixed} />}
                  </Link>
                  <button
                    type="button"
                    className="chore-done chore-done-small"
                    aria-label={`סימון כבוצע: ${r.name}`}
                    aria-pressed={isDone}
                    onClick={() => (isDone ? undone(r.id) : done(r.id, r.name))}
                  >
                    {isDone ? "✓" : ""}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {toastView}
    </>
  );
}
