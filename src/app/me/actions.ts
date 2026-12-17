"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, saveTheme } from "@/lib/theme";

/** Save my theme: on my users doc (for my other phones) and in this phone's cookie (for the first paint). */
export async function saveThemeAction(value: string): Promise<string> {
  const email = await requireAdmin();
  try {
    const theme = await saveTheme(getDb(), email, value);
    (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: THEME_COOKIE_MAX_AGE, sameSite: "lax" });
  } catch {
    return "לא נשמר, אפשר לנסות שוב";
  }
  revalidatePath("/", "layout");
  return "";
}
