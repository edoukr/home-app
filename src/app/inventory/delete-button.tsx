"use client";

import { useActionState } from "react";
import { useSaveExit } from "@/app/use-save-exit";
import { deleteItemAction, type DeleteItemState } from "./actions";

/** Deletes at once. The list then shows "נמחק" with an undo; back skips the deleted item's page. */
export function DeleteButton({ id, from }: { id: string; from?: string | null }) {
  const [state, action] = useActionState<DeleteItemState, FormData>(deleteItemAction, {});
  useSaveExit(state.done, true);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      {from && <input type="hidden" name="from" value={from} />}
      <button type="submit" className="button button-danger">מחיקת פריט</button>
    </form>
  );
}
