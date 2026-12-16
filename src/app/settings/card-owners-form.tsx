"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { AccountRow } from "@/lib/bank-inbox";
import type { Payer } from "@/lib/users";
import { saveCardOwnersAction } from "./actions";

/** Who owns each card: a tap saves the whole list at once, so fast taps all count. */
export function CardOwnersForm({ rows, people }: { rows: AccountRow[]; people: Payer[] }) {
  const [owners, setOwners] = useOptimistic(rows.map((r) => r.paidBy));
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const options = [...people.map((p) => ({ value: p.email, label: p.name })), { value: "", label: "לפי מי שמאשר" }];
  return (
    <section data-testid="card-owners">
      <h2 className="section-title">של מי כל כרטיס</h2>
      {rows.map((r, i) => (
        <div key={r.account} className="field">
          <span>{r.account}</span>
          <div className="chips" role="group" aria-label={r.account}>
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                className="chip-btn"
                aria-pressed={owners[i] === o.value}
                onClick={() => {
                  const next = owners.map((v, j) => (j === i ? o.value : v));
                  setSaved(false);
                  startTransition(async () => {
                    setOwners(next);
                    await saveCardOwnersAction(next);
                    setSaved(true);
                  });
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {(pending || saved) && <p className="copy-status" role="status">{pending ? "שומר…" : "נשמר"}</p>}
    </section>
  );
}
