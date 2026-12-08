import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { HOME_ACTIONS, cleanHidden, loadHiddenActions, saveHiddenActions } from "./home-actions";
import type { User } from "./users";

describe("home actions", () => {
  it("are the four quick buttons, in screen order", () => {
    expect(HOME_ACTIONS.map((a) => a.key)).toEqual(["expense", "shopping", "voice", "receipt"]);
  });

  it("cleanHidden keeps known keys once, in screen order", () => {
    expect(cleanHidden(["receipt", "x", "voice", "voice"])).toEqual(["voice", "receipt"]);
    expect(cleanHidden("voice")).toEqual([]);
    expect(cleanHidden(undefined)).toEqual([]);
  });

  it("loads nothing for nobody or a new person", async () => {
    const db = createMemoryDb();
    expect(await loadHiddenActions(db, null)).toEqual([]);
    expect(await loadHiddenActions(db, "a@x.com")).toEqual([]);
  });

  it("hides and shows per person, keeping the rest of the user", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana", displayName: "דנה" });
    expect(await saveHiddenActions(db, "a@x.com", ["voice"])).toEqual(["voice"]);
    expect(await saveHiddenActions(db, "a@x.com", ["voice", "expense", "bogus"])).toEqual(["expense", "voice"]);
    expect(await saveHiddenActions(db, "a@x.com", ["expense"])).toEqual(["expense"]);
    expect(await loadHiddenActions(db, "a@x.com")).toEqual(["expense"]);
    expect(await loadHiddenActions(db, "b@x.com")).toEqual([]);
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Dana", displayName: "דנה" });
  });

  it("creates the user when there is none yet", async () => {
    const db = createMemoryDb();
    await saveHiddenActions(db, "new@x.com", ["receipt"]);
    expect(await db.repo<User>("users").get("new@x.com")).toEqual({ id: "new@x.com", name: "", homeHidden: ["receipt"] });
  });
});
