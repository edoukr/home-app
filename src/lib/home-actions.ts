import type { Db } from "@/lib/db";
import type { User } from "@/lib/users";

/** The quick buttons under the floor plan, in screen order. Each person can hide any of them in ניהול. */
export const HOME_ACTIONS = [
  { key: "expense", label: "הוספת הוצאה" },
  { key: "shopping", label: "רשימת קניות" },
  { key: "voice", label: "להגיד במקום להקליד" },
  { key: "receipt", label: "צילום קבלה" },
] as const;

export type HomeAction = (typeof HOME_ACTIONS)[number]["key"];

/** Known keys only, once each, in screen order. Anything else gives an empty list. */
export function cleanHidden(raw: unknown): HomeAction[] {
  if (!Array.isArray(raw)) return [];
  return HOME_ACTIONS.map((a) => a.key).filter((k) => raw.includes(k));
}

/** The buttons this person hid. Nobody signed in: none. */
export async function loadHiddenActions(db: Db, email: string | null | undefined): Promise<HomeAction[]> {
  if (!email) return [];
  const user = await db.repo<User>("users").get(email);
  return cleanHidden(user?.homeHidden);
}

/**
 * Save the full list of buttons this person hides (each tap sends the whole list, so a later
 * save always carries the earlier taps too). Returns what was saved.
 */
export async function saveHiddenActions(db: Db, email: string, raw: unknown): Promise<HomeAction[]> {
  const repo = db.repo<User>("users");
  const next = cleanHidden(raw);
  if (await repo.get(email)) await repo.update(email, { homeHidden: next });
  else await repo.set(email, { name: "", homeHidden: next });
  return next;
}
