"use client";

import { useState, useTransition } from "react";
import { usageSheetNowAction } from "./actions";

export function SheetButton() {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        disabled={pending}
        data-testid="usage-sheet-now"
        onClick={() => start(async () => setMessage(await usageSheetNowAction()))}
      >
        {pending ? "כותב…" : "עדכן את הגיליון עכשיו"}
      </button>
      {message && (
        <p className="copy-status" role="status">
          {message}
        </p>
      )}
    </>
  );
}
