"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { Payer } from "@/lib/users";
import { saveRiseupAccountAction } from "./actions";

/** Whose RiseUp account it is: a tap on a name saves at once; "נשמר" says it reached the server. */
export function RiseupAccountForm({ owner, people }: { owner: string; people: Payer[] }) {
  const [shown, setShown] = useOptimistic(owner);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState({ saved: false, error: "" });
  return (
    <section data-testid="riseup-account">
      <h2 className="section-title">של מי החשבון</h2>
      <div className="chips" role="group" aria-label="של מי החשבון ברייזאפ">
        {people.map((p) => (
          <button
            key={p.email}
            type="button"
            className="chip-btn"
            aria-pressed={shown === p.email}
            onClick={() => {
              setStatus({ saved: false, error: "" });
              startTransition(async () => {
                setShown(p.email);
                const error = await saveRiseupAccountAction(p.email);
                setStatus({ saved: !error, error });
              });
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      {status.error && <small className="field-error" role="alert">{status.error}</small>}
      {(pending || status.saved) && <p className="copy-status" role="status">{pending ? "שומר…" : "נשמר"}</p>}
    </section>
  );
}
