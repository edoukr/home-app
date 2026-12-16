import { logDisplayName } from "@/lib/audit-settings";
import type { Db } from "@/lib/db";
import { displayNameError, userName, type Payer, type User } from "@/lib/users";

export type DisplayNameResult = { ok: true; name: string } | { ok: false; error: string };

export type PersonRow = Payer & { label: string };

/** One row per person: the viewer first ("השם שלי"), the others by email ("השם של <name>"). */
export function personRows(people: Payer[], me: string): PersonRow[] {
  const mine = people.filter((p) => p.email === me);
  const others = people.filter((p) => p.email !== me);
  return [...mine, ...others].map((p) => ({ ...p, label: p.email === me ? "השם שלי" : `השם של ${p.name}` }));
}

/** Sets the name shown in the app for one known person. Audited. An empty name goes back to the Google name. */
export async function saveDisplayName(db: Db, email: string, raw: string, actor = "", now: Date = new Date()): Promise<DisplayNameResult> {
  const empty = !raw.trim();
  const bad = empty ? undefined : displayNameError(raw);
  if (bad) return { ok: false, error: bad };
  const repo = db.repo<User>("users");
  const prev = await repo.get(email);
  if (!prev) return { ok: false, error: "לא מצאנו את האדם הזה" };
  const next: User = { ...prev, displayName: empty ? undefined : raw.trim() };
  const data: Partial<User> = { ...next };
  delete data.id;
  if (empty) delete data.displayName;
  await repo.set(email, data as Omit<User, "id">);
  const name = userName(next);
  await logDisplayName(db, actor, email, userName(prev), name, now);
  return { ok: true, name };
}
