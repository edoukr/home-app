/**
 * After a deploy, a page opened before it still runs the old code. Its Server Actions are
 * unknown to the new server ("Server Action ... was not found"), so a tap would fail.
 * The fix is a reload: the page gets the new code and the tap can be made again.
 */

/** sessionStorage key: when this tab last reloaded for a new version (ms). */
export const RELOADED_KEY = "new-version-reload";
/** Never reload twice within this time: a real bug must not loop the page. */
export const RELOAD_GAP_MS = 30_000;
/** What the page says after such a reload. */
export const UPDATED_TEXT = "האפליקציה עודכנה. נסו שוב.";

/** A Server Action this server does not know: the page is from an older (or newer) deploy. */
export function isNewVersionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  return name === "UnrecognizedActionError" || (typeof message === "string" && /Server Action "[^"]*" was not found/.test(message));
}

/** Reload for this error? Only for a new version, and not again right after the last time. */
export function shouldReload(error: unknown, lastReload: string | null, now: number): boolean {
  if (!isNewVersionError(error)) return false;
  const last = Number(lastReload);
  return !(Number.isFinite(last) && last > 0 && now - last < RELOAD_GAP_MS);
}

/** Show "updated" once, on the first load after a reload for a new version. */
export function justUpdated(lastReload: string | null, now: number): boolean {
  const last = Number(lastReload);
  return Number.isFinite(last) && last > 0 && now - last < RELOAD_GAP_MS;
}
