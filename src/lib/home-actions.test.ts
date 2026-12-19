import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { HOME_ACTIONS, cleanHidden, loadHomePrefs, saveHiddenActions } from "./home-actions";
import type { User } from "./users";

describe("home actions", () => {
  it("are the three quick buttons, in screen order", () => {
    expect(HOME_ACTIONS.map((a) => a.key)).toEqual(["expense", "shopping", "receipt"]);
  });

  it("cleanHidden keeps known keys once, in screen order; the old voice key is dropped", () => {
    expect(cleanHidden(["receipt", "x", "voice", "shopping", "shopping"])).toEqual(["shopping", "receipt"]);
    expect(cleanHidden("receipt")).toEqual([]);
    expect(cleanHidden(undefined)).toEqual([]);
  });

  it("loads nothing for nobody or a new person", async () => {
    const db = createMemoryDb();
    expect(await loadHomePrefs(db, null)).toEqual({ hidden: [], theme: "system" });
    expect(await loadHomePrefs(db, "a@x.com")).toEqual({ hidden: [], theme: "system" });
  });

  it("hides and shows per person, keeping the rest of the user", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana", displayName: "דנה" });
    expect(await saveHiddenActions(db, "a@x.com", ["shopping"])).toEqual(["shopping"]);
    expect(await saveHiddenActions(db, "a@x.com", ["shopping", "expense", "bogus"])).toEqual(["expense", "shopping"]);
    expect(await saveHiddenActions(db, "a@x.com", ["expense"])).toEqual(["expense"]);
    expect(await loadHomePrefs(db, "a@x.com")).toEqual({ hidden: ["expense"], theme: "system" });
    expect(await loadHomePrefs(db, "b@x.com")).toEqual({ hidden: [], theme: "system" });
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Dana", displayName: "דנה" });
  });

  it("loads the saved theme with the hidden buttons", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana", homeHidden: ["receipt"], theme: "dark" });
    expect(await loadHomePrefs(db, "a@x.com")).toEqual({ hidden: ["receipt"], theme: "dark" });
  });

  it("creates the user when there is none yet", async () => {
    const db = createMemoryDb();
    await saveHiddenActions(db, "new@x.com", ["receipt"]);
    expect(await db.repo<User>("users").get("new@x.com")).toEqual({ id: "new@x.com", name: "", homeHidden: ["receipt"] });
  });
});
