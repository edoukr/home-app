"use client";

/** Closes the surrounding <details> sheet without doing anything. */
export function CloseSheetButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="text-button"
      onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
    >
      {label}
    </button>
  );
}
