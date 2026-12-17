// Light, dark or like the phone: each person's own choice (PRODUCT.md, "שלי").
// Saved on the person's users doc (so a new phone can pick it up) and in a cookie (so every page
// paints in it from the first byte, with no extra read).

import type { Db } from "@/lib/db";
import type { User } from "@/lib/users";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = { system: "כמו בטלפון", light: "בהיר", dark: "כהה" };

export const THEME_COOKIE = "theme";
/** One year: the choice stays until it changes. */
export const THEME_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

/** A known theme, else "system". */
export function cleanTheme(value: unknown): Theme {
  return THEMES.includes(value as Theme) ? (value as Theme) : "system";
}

/** The html data-theme value: "light" or "dark", none when it follows the phone. */
export function themeAttr(theme: Theme): "light" | "dark" | undefined {
  return theme === "system" ? undefined : theme;
}

/** The browser bar color for a picked theme; undefined follows the phone. */
export function themeColor(theme: Theme): string | undefined {
  return theme === "light" ? "#fff8ec" : theme === "dark" ? "#0f2e4a" : undefined;
}

/** The theme in a browser cookie string (document.cookie), else "system". */
export function cookieTheme(cookie: string): Theme {
  const part = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${THEME_COOKIE}=`));
  return cleanTheme(part?.slice(THEME_COOKIE.length + 1));
}

/** The document.cookie line that saves a theme on this phone for a year. */
export function themeCookieLine(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
}

/** This person's saved theme. */
export async function loadTheme(db: Db, email: string | null | undefined): Promise<Theme> {
  if (!email) return "system";
  return cleanTheme((await db.repo<User>("users").get(email))?.theme);
}

/** Save this person's theme. Returns the clean value saved. */
export async function saveTheme(db: Db, email: string, value: unknown): Promise<Theme> {
  const theme = cleanTheme(value);
  const repo = db.repo<User>("users");
  if (await repo.get(email)) await repo.update(email, { theme });
  else await repo.set(email, { name: "", theme });
  return theme;
}
