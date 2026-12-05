"use client";

import Link from "next/link";
import { withFrom } from "@/lib/nav";
import type { ChoreRow } from "@/lib/chores";
import { ChoreBar } from "../chore-bar";
import { useDone } from "../use-done";

export type ListGroup = { title: string; rows: ChoreRow[] };

export function AllList({ groups, doneIds }: { groups: ListGroup[]; doneIds: string[] }) {
  const { overrides, done, undone, toastView } = useDone();
  return (
    <>
      {groups.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="section-title">{g.title}</h2>
          <ul className="chore-rows">
            {g.rows.map((r) => {
              const isDone = overrides[r.id] ?? doneIds.includes(r.id);
              return (
              <li key={r.id} className="chore-row" data-testid="chore-row">
                <Link href={withFrom(`/chores/${r.id}/edit`, "/chores/all")} className="chore-info">
                  <span className="chore-name">{r.name}</span>
                  {r.sub && <small className="chore-sub">{r.sub}</small>}
                  <ChoreBar tone={r.tone} fill={r.fill} />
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
