/**
 * Tabs of a room are prefetched in full and kept up to `staleTimes.static` (60 s). A tick on one tab
 * leaves the other one's copy old (#1714). `revalidatePath` would fix it but clears every prefetch
 * (#1547), so the change is noted here and the next tab tap fetches fresh data instead.
 */
const changed = new Set<string>();

/** Something in this room changed on this phone: its other tabs may be old. */
export function markRoomChanged(room: string): void {
  changed.add(room);
}

/** True once after a change: the caller fetches the tab fresh. */
export function takeRoomChanged(room: string): boolean {
  return changed.delete(room);
}
