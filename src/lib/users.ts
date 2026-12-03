import type { Db } from "@/lib/db";

export type User = { id: string; name: string };

/** First word of the name; falls back to the part of the email before "@". */
export function firstName(name: string | null | undefined, email: string): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first || email.split("@")[0];
}

/** On sign-in: remember the Google profile name as users/{email}. */
export async function recordSignIn(db: Db, email: string, name: string | null | undefined): Promise<void> {
  const clean = (name ?? "").trim();
  if (!clean) return;
  await db.repo<User>("users").set(email, { name: clean });
}

/** email -> first name, for the given emails. */
export async function loadFirstNames(db: Db, emails: string[]): Promise<Record<string, string>> {
  const repo = db.repo<User>("users");
  const out: Record<string, string> = {};
  for (const email of new Set(emails)) out[email] = firstName((await repo.get(email))?.name, email);
  return out;
}

export type Payer = { email: string; name: string };

/** The other people in `users` (everyone except `me`), sorted by email. */
export async function loadOtherUsers(db: Db, me: string): Promise<Payer[]> {
  const all = await db.repo<User>("users").list();
  return all
    .filter((u) => u.id !== me)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((u) => ({ email: u.id, name: firstName(u.name, u.id) }));
}

/** Who paid: the requested user if it is me or a known user, else me. */
export function resolvePayer(me: string, requested: string, others: Payer[]): string {
  return others.some((o) => o.email === requested) ? requested : me;
}
