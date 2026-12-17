import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { User } from "@/lib/users";
import { THEMES, THEME_LABELS, cleanTheme, cookieTheme, themeCookieLine, loadTheme, saveTheme, themeAttr, themeColor } from "./theme";

describe("theme", () => {
  it("three choices, each with a Hebrew name", () => {
    expect(THEMES.map((t) => THEME_LABELS[t])).toEqual(["כמו בטלפון", "בהיר", "כהה"]);
  });
  it("cleanTheme keeps a known theme, else follows the phone", () => {
    expect(cleanTheme("dark")).toBe("dark");
    expect(cleanTheme("light")).toBe("light");
    for (const bad of [undefined, null, "", "blue", 1]) expect(cleanTheme(bad)).toBe("system");
  });
  it("themeAttr and themeColor", () => {
    expect(themeAttr("system")).toBeUndefined();
    expect(themeAttr("dark")).toBe("dark");
    expect(themeColor("light")).toBe("#fff8ec");
    expect(themeColor("dark")).toBe("#0f2e4a");
    expect(themeColor("system")).toBeUndefined();
  });
  it("reads the theme from a cookie string and writes the line that saves it", () => {
    expect(cookieTheme("a=1; theme=dark; b=2")).toBe("dark");
    expect(cookieTheme("theme=light")).toBe("light");
    expect(cookieTheme("theme=pink")).toBe("system");
    expect(cookieTheme("mytheme=dark")).toBe("system");
    expect(cookieTheme("")).toBe("system");
    expect(themeCookieLine("dark")).toBe("theme=dark; path=/; max-age=31536000; samesite=lax");
  });

  it("save and load per person", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana" });
    expect(await loadTheme(db, "a@x.com")).toBe("system");
    expect(await saveTheme(db, "a@x.com", "dark")).toBe("dark");
    expect(await loadTheme(db, "a@x.com")).toBe("dark");
    expect((await db.repo<User>("users").get("a@x.com"))?.name).toBe("Dana");
    expect(await saveTheme(db, "new@x.com", "nope")).toBe("system");
    expect(await db.repo<User>("users").get("new@x.com")).toEqual({ id: "new@x.com", name: "", theme: "system" });
    expect(await loadTheme(db, undefined)).toBe("system");
  });
});
