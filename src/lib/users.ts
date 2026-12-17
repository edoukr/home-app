import type { Db } from "@/lib/db";

export type User = {
  id: string;
  name: string;
  /** Name shown in the app, set in ניהול. Wins over the Google name. Never overwritten by sign-in. */
  displayName?: string;
  /** ISO time the app was last opened. */
  lastSeenAt?: string;
  /** Home screen buttons this person hid (see home-actions.ts). */
  homeHidden?: string[];
  /** Light, dark or like the phone (see theme.ts). */
  theme?: "system" | "light" | "dark";
};

/** The name to show: the display name if set, else the first word of the Google name, else the email start. */
export function firstName(name: string | null | undefined, email: string, displayName?: string | null): string {
  const shown = (displayName ?? "").trim();
  if (shown) return shown;
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first || email.split("@")[0];
}

/** The shown name of a stored user. */
export const userName = (u: Pick<User, "id" | "name" | "displayName">): string => firstName(u.name, u.id, u.displayName);

/** On sign-in: remember the Google profile name as users/{email}. Keeps what was set by hand. */
export async function recordSignIn(db: Db, email: string, name: string | null | undefined): Promise<void> {
  const clean = (name ?? "").trim();
  if (!clean) return;
  const repo = db.repo<User>("users");
  const prev = await repo.get(email);
  await repo.set(email, {
    name: clean,
    ...(prev?.displayName ? { displayName: prev.displayName } : {}),
    ...(prev?.lastSeenAt ? { lastSeenAt: prev.lastSeenAt } : {}),
    ...(prev?.homeHidden ? { homeHidden: prev.homeHidden } : {}),
    ...(prev?.theme ? { theme: prev.theme } : {}),
  });
}

/** Minutes between two "last seen" writes per person. */
export const SEEN_EVERY_MINUTES = 5;

/** Remember that this person opened the app. Writes at most once per SEEN_EVERY_MINUTES. Never throws. */
export async function touchLastSeen(db: Db, email: string | null | undefined, now: Date = new Date()): Promise<void> {
  if (!email) return;
  try {
    const repo = db.repo<User>("users");
    const prev = await repo.get(email);
    if (now.getTime() - Date.parse(prev?.lastSeenAt ?? "") < SEEN_EVERY_MINUTES * 60_000) return;
    if (prev) await repo.update(email, { lastSeenAt: now.toISOString() });
    else await repo.set(email, { name: "", lastSeenAt: now.toISOString() });
  } catch {
    // Nice to have. Never break a page for it.
  }
}

/** email -> shown name, for the given emails. */
export async function loadFirstNames(db: Db, emails: string[]): Promise<Record<string, string>> {
  const repo = db.repo<User>("users");
  const unique = [...new Set(emails)];
  const users = await Promise.all(unique.map((email) => repo.get(email)));
  return Object.fromEntries(unique.map((email, i) => [email, firstName(users[i]?.name, email, users[i]?.displayName)]));
}

/** The shown name of the signed-in person: display name, else the session's Google name. */
export async function loadMyName(db: Db, email: string, sessionName: string | null | undefined): Promise<string> {
  const u = await db.repo<User>("users").get(email);
  return firstName(sessionName || u?.name, email, u?.displayName);
}

export type Payer ={ email: string; name: string };

/** Everyone in `users`, sorted by email. */
export async function loadPeople(db: Db): Promise<Payer[]> {
  const all = await db.repo<User>("users").list();
  return all.sort((a, b) => a.id.localeCompare(b.id)).map((u) => ({ email: u.id, name: userName(u) }));
}

/** The other people in `users` (everyone except `me`), sorted by email. */
export async function loadOtherUsers(db: Db, me: string): Promise<Payer[]> {
  return (await loadPeople(db)).filter((p) => p.email !== me);
}

/** An edit's requested payer if it is me or a known user, else "" (leave the payer as it was). */
export function allowedPayer(me: string, requested: string, others: Payer[]): string {
  return requested === me || others.some((o) => o.email === requested) ? requested : "";
}

/** Who paid: the requested user if it is me or a known user, else me. */
export function resolvePayer(me: string, requested: string, others: Payer[]): string {
  return others.some((o) => o.email === requested) ? requested : me;
}

export const DISPLAY_NAME_MAX = 20;

/** What is wrong with a typed name, or undefined when it is fine. */
export function displayNameError(raw: string): string | undefined {
  const name = raw.trim();
  if (!name) return "צריך שם";
  if (name.length > DISPLAY_NAME_MAX) return `עד ${DISPLAY_NAME_MAX} אותיות`;
  if (name.includes("@")) return "בלי @";
  return undefined;
}

/** A short name, not empty, no email. */
export function cleanDisplayName(raw: string): string | undefined {
  return displayNameError(raw) ? undefined : raw.trim();
}
