/** How often the open shopping list looks again, so the other phone's ticks show up (Edo, 2026-12-16, #778). */
export const POLL_MS = 10_000;

export type PollState = {
  /** `document.visibilityState === "visible"`. */
  visible: boolean;
  /** `document.hasFocus()`. */
  focused: boolean;
  /** The finish sheet, the save offer, or the add box is in use. */
  busy: boolean;
  /** A tick or other action is still being saved. */
  saving: boolean;
  /** Time of the last tick on this phone (ms), or null. */
  lastActionAt: number | null;
  now: number;
};

/** True when a quiet refresh is allowed now. A tick skips the next poll: the screen already shows it. */
export function shouldPoll(s: PollState): boolean {
  if (!s.visible || !s.focused || s.busy || s.saving) return false;
  return s.lastActionAt === null || s.now - s.lastActionAt >= POLL_MS;
}
