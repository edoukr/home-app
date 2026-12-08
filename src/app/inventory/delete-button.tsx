"use client";

import { deleteItemAction } from "./actions";

/** Deletes at once. The list then shows "נמחק" with an undo. */
export function DeleteButton({ id, from }: { id: string; from?: string | null }) {
  return (
    <form action={deleteItemAction}>
      <input type="hidden" name="id" value={id} />
      {from && <input type="hidden" name="from" value={from} />}
      <button type="submit" className="button button-danger">מחיקת פריט</button>
    </form>
  );
}
