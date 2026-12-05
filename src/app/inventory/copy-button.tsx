"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copies the text. If the browser refuses, it opens the share sheet when the phone has one,
 * and otherwise shows the text in a box, selected, to copy by hand.
 */
export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state === "failed") {
      box.current?.focus();
      box.current?.select();
    }
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
      return;
    } catch {
      // Fall through to the share sheet.
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        setState("idle");
        return;
      } catch (e) {
        // The person closed the share sheet: nothing more to say.
        if (e instanceof DOMException && e.name === "AbortError") {
          setState("idle");
          return;
        }
      }
    }
    setState("failed");
  }
  return (
    <>
      <button type="button" className="text-button" onClick={copy}>
        העתקה כטקסט
      </button>
      <p role="status" className="copy-status">
        {state === "done" && "הועתק"}
        {state === "failed" && "ההעתקה לא הצליחה, אפשר לסמן את הטקסט ולהעתיק"}
      </p>
      {state === "failed" && (
        <textarea
          ref={box}
          className="copy-text"
          readOnly
          dir="auto"
          aria-label="הטקסט של הרשימה"
          rows={Math.min(12, text.split("\n").length + 1)}
          value={text}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </>
  );
}
