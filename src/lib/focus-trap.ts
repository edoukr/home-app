/**
 * Where Tab goes inside a sheet with `count` focusable things, when focus is on index `at`
 * (-1: focus is outside the sheet). It wraps at both ends.
 */
export function nextFocus(count: number, at: number, back: boolean): number {
  if (count <= 0) return 0;
  if (at < 0) return back ? count - 1 : 0;
  return back ? (at - 1 + count) % count : (at + 1) % count;
}
