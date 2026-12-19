import { deleteExpenseAction } from "./actions";

/** One tap deletes (Edo, 2026-12-17, #1129). The toast "ההוצאה נמחקה · ביטול" brings it back. */
export function DeleteButton({ id, from }: { id: string; from?: string | null }) {
  return (
    <form action={deleteExpenseAction}>
      <input type="hidden" name="id" value={id} />
      {from && <input type="hidden" name="from" value={from} />}
      <button type="submit" className="text-button text-button-danger">
        מחיקת הוצאה
      </button>
    </form>
  );
}
