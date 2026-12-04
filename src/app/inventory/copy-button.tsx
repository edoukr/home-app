"use client";

import { useState } from "react";

/** Copies the text. If the browser refuses, the text stays selectable above. */
export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  }
  return (
    <>
      <button type="button" className="button" onClick={copy}>
        העתקה כטקסט
      </button>
      <p role="status" className="copy-status">
        {state === "done" && "הועתק"}
        {state === "failed" && "ההעתקה לא הצליחה, אפשר לסמן את הטקסט ולהעתיק"}
      </p>
    </>
  );
}
