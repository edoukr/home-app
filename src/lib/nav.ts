/** Navigation helpers: "back" and "after save" return to where the user came from. */

const MAX_FROM = 200;

/**
 * A `from` value is only trusted when it is a same-origin path:
 * starts with a single `/`, no scheme, no backslash, no control characters.
 * Returns the path, or null when it is missing or unsafe.
 */
export function safeFrom(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (typeof v !== "string") return null;
  if (!v.startsWith("/") || v.startsWith("//")) return null;
  if (v.length > MAX_FROM) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(v)) return null;
  return v;
}

/** Where to go after a save/delete: `from` when safe, else the screen's default. */
export function afterSave(from: unknown, fallback: string): string {
  return safeFrom(from) ?? fallback;
}

/** Pages that can say "<name> נשמרה" after a chore save. */
const SAVED_PAGES = new Set(["/chores", "/chores/all"]);

/** `to` with `saved=<id>` when it is a chore page that shows the saved notice; else `to` unchanged. */
export function withSaved(to: string, id: string): string {
  const path = to.split(/[?#]/)[0];
  if (!SAVED_PAGES.has(path)) return to;
  return `${to}${to.includes("?") ? "&" : "?"}saved=${encodeURIComponent(id)}`;
}

/** The toast after a save. */
export function savedText(name: string): string {
  return `${name} נשמרה`;
}

/** The toast after the order day is brought back. */
export function restoredText(name: string): string {
  return `${name} חזר`;
}

/** `href` with a `from` query so the target screen knows where to return. */
export function withFrom(href: string, from: string): string {
  const safe = safeFrom(from);
  if (!safe) return href;
  return `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(safe)}`;
}

/** The approvals inbox, with a way back to `from`. */
export function inboxHref(from: string): string {
  return withFrom("/expenses/inbox", from);
}

const LABELS: Record<string, string> = {
  "/": "כל החדרים",
  "/settings": "ניהול",
  "/me": "שלי",
  "/settings/stores": "מקומות קנייה",
  "/settings/syncs": "היסטוריית עדכונים",
  "/settings/audit": "פעולות",
  "/settings/learned": "מה האפליקציה למדה",
  "/settings/shopping": "רשימת קניות",
  "/settings/monitoring": "ניטור",
  "/settings/riseup": "רייזאפ",
  "/expenses/trends": "מגמות",
  "/settings/gmail": "מייל",
  "/settings/notifications": "התראות",
  "/inventory": "מטבח",
  "/inventory/shopping": "מטבח · קניות",
  "/inventory/receipts": "קבלות",
  "/expenses": "משרד",
  "/expenses/budgets": "תקציב חודשי",
  "/expenses/inbox": "תנועות מהבנק לאישור",
  "/meals": "מטבח · ארוחות",
  "/projects": "פרויקטים",
  "/smart-home": "בית חכם",
  "/smart-home/graphs": "גרפים",
  "/media": "סרטים וסדרות",
  "/chores": "היום",
  "/chores/all": "כל המטלות",
  "/house-book": "ספר הבית",
  "/house-book/new": "פריט חדש",
  "/settings/decisions": "החלטות",
  "/privacy": "פרטיות",
  "/expenses/bills": "חשבונות",
  "/inventory/new": "פריט חדש",
  "/settings/stores/new": "מקום קנייה חדש",
};

/** Hebrew name of a screen, or null when we have no name for it. */
export function screenLabel(path: string): string | null {
  const pathname = path.split(/[?#]/)[0];
  if (LABELS[pathname]) return LABELS[pathname];
  if (pathname === "/projects/new") return "פרויקט חדש";
  if (pathname === "/meals/new") return "ארוחה חדשה";
  if (/^\/settings\/items\/[^/]+$/.test(pathname)) return "היסטוריית הפריט";
  if (/^\/settings\/stores\/[^/]+$/.test(pathname)) return "מקום קנייה";
  if (/^\/projects\/[^/]+$/.test(pathname)) return "פרויקט";
  if (/^\/meals\/[^/]+$/.test(pathname)) return "ארוחה";
  return null;
}

/**
 * Back-link text: "→ <screen>" when the target is known, else the name of
 * `fallback` (the screen's default parent), else "→ חזרה".
 */
export function backLabel(target: string | null | undefined, fallback?: string | null): string {
  const name = (target ? screenLabel(target) : null) ?? (fallback ? screenLabel(fallback) : null);
  return `→ ${name ?? "חזרה"}`;
}

/** The stack after a back step: drops the current page so the previous one is last. */
export function popPath(stack: readonly string[]): string[] {
  return stack.slice(0, -1);
}

const MAX_STACK = 30;

/**
 * Track the pages visited in this tab. Going to the page before the current
 * one counts as "back" and pops; the same page again changes nothing.
 */
export function pushPath(stack: readonly string[], path: string): string[] {
  if (stack[stack.length - 1] === path) return [...stack];
  if (stack.length >= 2 && stack[stack.length - 2] === path) return stack.slice(0, -1);
  // Saving "/x/new" redirects (replace) to "/x/<id>": the form is gone, so it is not a place to go back to.
  const last = stack[stack.length - 1];
  const form = last?.split(/[?#]/)[0].match(/^(.*)\/new$/);
  const saved = form !== null && form !== undefined && path.split(/[?#]/)[0].startsWith(`${form[1]}/`);
  // Same for the pause form: saving or ending it redirects to היום, and the form must not stay behind it.
  const pauseDone = last?.split(/[?#]/)[0] === "/chores/pause" && path.split(/[?#]/)[0] === "/chores";
  const base = saved || pauseDone ? stack.slice(0, -1) : stack;
  return [...base, path].slice(-MAX_STACK);
}

/** The page before the current one in this tab, or null. */
export function previousPath(stack: readonly string[]): string | null {
  return stack.length >= 2 ? stack[stack.length - 2] : null;
}

/**
 * True when this document was opened from outside the app (another site, a bookmark, a typed address).
 * The saved stack is from an earlier visit then, and browser history does not match it.
 */
export function cameFromOutside(referrer: string, origin: string): boolean {
  if (!referrer) return true;
  try {
    return new URL(referrer).origin !== origin;
  } catch {
    return true;
  }
}

/** Parse the stack stored in sessionStorage; anything odd gives an empty stack. */
export function parseStack(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter((p): p is string => safeFrom(p) !== null).slice(-MAX_STACK);
  } catch {
    return [];
  }
}

/**
 * Decide what "back" does on `pathname`.
 * - `href`: where the link points (and where to go when not using history).
 * - `useHistory`: go back in browser history instead, so history and the nav stack stay in step.
 * Back uses history when the target is exactly the previous page in this tab.
 * Back never goes deeper into the current page's own subtree (e.g. /inventory → /inventory/shopping).
 */
export function backTarget(
  pathname: string,
  from: string | null | undefined,
  prev: string | null,
  fallback: string,
  /** True when the browser history can't be trusted (e.g. back from an OAuth round trip): link, never history. */
  noHistory = false,
): { href: string; useHistory: boolean } {
  const path = (p: string) => p.split(/[?#]/)[0];
  const usablePrev = prev && !path(prev).startsWith(`${pathname.replace(/\/$/, "")}/`) ? prev : null;
  if (from) return { href: from, useHistory: !noHistory && usablePrev !== null && path(from) === path(usablePrev) };
  if (usablePrev) return { href: usablePrev, useHistory: !noHistory };
  return { href: fallback, useHistory: false };
}

/**
 * How a form leaves after a save: "back" (one history step) when `target` is the page
 * before the form in this tab, so history is [.., list] not [.., list, list]; else "replace".
 */
export function saveExit(pathname: string, target: string, prev: string | null): "back" | "replace" {
  return backTarget(pathname, target, prev, target).useHistory ? "back" : "replace";
}

export type NavTab = {
  href: string;
  label: string;
  /** Path prefixes that make this tab the current one. */
  prefixes: readonly string[];
};

/** Bottom bar: home, then the 4 rooms. First is at the inline-start. */
export const NAV_TABS: readonly NavTab[] = [
  { href: "/", label: "בית", prefixes: [] },
  { href: "/inventory", label: "מטבח", prefixes: ["/inventory", "/meals"] },
  { href: "/expenses", label: "משרד", prefixes: ["/expenses"] },
  { href: "/chores", label: "שירות", prefixes: ["/chores", "/projects", "/house-book"] },
  { href: "/smart-home", label: "בית חכם", prefixes: ["/smart-home"] },
];

/** The tab to highlight for `path`, or null (e.g. /settings/*). Home only matches "/". */
export function activeTab(path: string): string | null {
  const pathname = path.split(/[?#]/)[0].replace(/(.)\/$/, "$1");
  if (pathname === "/") return "/";
  const tab = NAV_TABS.find((t) => t.prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`)));
  return tab ? tab.href : null;
}
