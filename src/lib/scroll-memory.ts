/** Remembers where a list was scrolled, so a save that goes back lands in the same place. */

const KEY = "scroll-memory";
const PENDING = "scroll-restore";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Record the scroll position of `path` (while its list is on screen). */
export function rememberScroll(store: Store, path: string, y: number): void {
  store.setItem(KEY, JSON.stringify({ path, y: Math.max(0, Math.round(y)) }));
}

/** Ask the list at `path` to restore its remembered scroll the next time it shows. */
export function requestRestore(store: Store, path: string): void {
  store.setItem(PENDING, path);
}

/** The scroll to restore for `path`, once. 0 when nothing was asked for or remembered. */
export function takeRestore(store: Store, path: string): number {
  if (store.getItem(PENDING) !== path) return 0;
  store.removeItem(PENDING);
  try {
    const saved = JSON.parse(store.getItem(KEY) ?? "null") as { path?: unknown; y?: unknown } | null;
    return saved && saved.path === path && typeof saved.y === "number" ? saved.y : 0;
  } catch {
    return 0;
  }
}
