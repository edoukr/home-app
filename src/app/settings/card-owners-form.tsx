"use client";

import { useActionState } from "react";
import type { AccountRow } from "@/lib/bank-inbox";
import type { Payer } from "@/lib/users";
import { saveCardOwnersAction, type CardOwnersState } from "./actions";

export function CardOwnersForm({ rows, people }: { rows: AccountRow[]; people: Payer[] }) {
  const [state, action, pending] = useActionState<CardOwnersState, FormData>(saveCardOwnersAction, {});
  return (
    <form action={action} className="expense-form" data-testid="card-owners" key={rows.map((r) => r.paidBy).join("|")}>
      <h2>של מי כל כרטיס</h2>
      <small className="field-hint">תנועות מהכרטיס ירשמו על שם הבעלים, גם כשהשני לוחץ אישור</small>
      {rows.map((r, i) => (
        <label className="field" key={r.account}>
          <span>{r.account}</span>
          <select name={`owner-${i}`} defaultValue={r.paidBy}>
            <option value="">לפי מי שמאשר</option>
            {people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
          </select>
        </label>
      ))}
      <button type="submit" className="button button-quiet" disabled={pending}>שמירה</button>
      {state.saved && <p className="copy-status" role="status">נשמר</p>}
    </form>
  );
}
