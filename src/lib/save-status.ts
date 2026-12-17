/** The one status line every save in ניהול shows: "שומר…" while saving, "נשמר" after, nothing otherwise. */
export function saveLabel(s: { pending: boolean; saved: boolean }): string {
  if (s.pending) return "שומר…";
  return s.saved ? "נשמר" : "";
}

/** The first field with an error, in the order the fields appear on screen. */
export function firstErrorField(errors: Record<string, string | undefined>, order: readonly string[]): string | undefined {
  return order.find((name) => !!errors[name]);
}
