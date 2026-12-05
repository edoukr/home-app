"use client";

import Link from "next/link";
import { useState } from "react";
import { withFrom } from "@/lib/nav";
import type { ChoreRow } from "@/lib/chores";
import { ChoreBar } from "../chore-bar";
import { useDone } from "../use-done";

export type ListGroup = { title: string; rows: ChoreRow[] };

/** `doneBy`: who did each chore today (first name), by chore id. */
export function AllList({ groups, doneBy }: { groups: ListGroup[]; doneBy: Record<string, string> }) {
  const { overrides, done, undone, toastView } = useDone();
  // Order is set when the page opens. A tap changes the row, never where it sits, until you leave.
  const [order] = useState(() => groups.map((g) => ({ title: g.title, ids: g.rows.map((r) => r.id) })));
  const rows = new Map(groups.flatMap((g) => g.rows.map((r) => [r.id, r] as const)));
  return (
    <>
      {order.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="section-title">{g.title}</h2>
          <ul className="chore-rows">
            {g.ids.flatMap((id) => {
              const r = rows.get(id);
              if (!r) return [];
              const isDone = overrides[r.id] ?? r.id in doneBy;
              const who = doneBy[r.id];
              return (
                <li key={r.id} className="chore-row" data-testid="chore-row" data-done={isDone}>
                  <Link href={withFrom(`/chores/${r.id}/edit`, "/chores/all")} prefetch={false} className="chore-info">
                    <span className="chore-name">{r.name}</span>
                    {isDone ? (
                      <small className="chore-sub" data-testid="done-line">{who ? `היום · ${who}` : "היום"}</small>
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
