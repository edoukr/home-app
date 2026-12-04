"use client";

import { useState } from "react";
import { deleteItemAction } from "./actions";

/** Delete asks first: one tap shows "למחוק?", the second tap deletes. */
export function DeleteButton({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="button button-danger" onClick={() => setAsking(true)}>
        מחיקת פריט
      </button>
    );
  }
  return (
    <form action={deleteItemAction} className="confirm" role="alertdialog" aria-label="אישור מחיקה">
      <input type="hidden" name="id" value={id} />
      <p><strong>למחוק את הפריט?</strong> אי אפשר לבטל.</p>
      <button type="submit" className="button button-danger">כן, למחוק</button>
      <button type="button" className="text-button" onClick={() => setAsking(false)}>לא, להשאיר</button>
    </form>
  );
}
