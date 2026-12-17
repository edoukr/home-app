import type { Db } from "@/lib/db";
import type { User } from "@/lib/users";
import { cleanTheme, type Theme } from "@/lib/theme";

/** The quick buttons under the floor plan, in screen order. Each person can hide any of them in ניהול. */
export const HOME_ACTIONS = [
  { key: "expense", label: "הוספת הוצאה" },
  { key: "shopping", label: "רשימת קניות" },
  { key: "receipt", label: "צילום קבלה" },
] as const;

export type HomeAction = (typeof HOME_ACTIONS)[number]["key"];

/** Known keys only, once each, in screen order. Anything else gives an empty list. */
export function cleanHidden(raw: unknown): HomeAction[] {
  if (!Array.isArray(raw)) return [];
  return HOME_ACTIONS.map((a) => a.key).filter((k) => raw.includes(k));
}

/** The buttons this person hid and their saved theme, in one read. Nobody signed in: none, like the phone. */
export async function loadHomePrefs(db: Db, email: string | null | undefined): Promise<{ hidden: HomeAction[]; theme: Theme }> {
  if (!email) return { hidden: [], theme: "system" };
  const user = await db.repo<User>("users").get(email);
  return { hidden: cleanHidden(user?.homeHidden), theme: cleanTheme(user?.theme) };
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
