export type Box = { top: number; bottom: number };

/**
 * How far to scroll the page down (px) so the next undone card is not under a toast.
 * `cards` are the undone cards, top to bottom; `toastTop` is the toast's top edge.
 * Only the first card the toast covers counts: it is the next one to tap.
 * Never scrolls so far that the card itself leaves the top of the screen.
 */
export function scrollAboveToast(cards: Box[], toastTop: number, gap = 8, viewTop = 0): number {
  const covered = cards.find((c) => c.bottom > toastTop - gap);
  if (!covered) return 0;
  const delta = covered.bottom - toastTop + gap;
  return Math.max(0, Math.min(delta, covered.top - viewTop));
}
