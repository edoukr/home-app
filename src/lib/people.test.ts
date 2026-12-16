import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { personRows, saveDisplayName } from "./people";
import type { User } from "./users";

describe("personRows", () => {
  const people = [{ email: "a@x.com", name: "עידו" }, { email: "b@x.com", name: "דפנה" }];
  it("puts the viewer first and labels each row", () => {
    expect(personRows(people, "b@x.com").map((r) => [r.email, r.label])).toEqual([["b@x.com", "השם שלי"], ["a@x.com", "השם של עידו"]]);
    expect(personRows(people, "a@x.com").map((r) => r.label)).toEqual(["השם שלי", "השם של דפנה"]);
  });
  it("labels everyone as others when the viewer is unknown", () => {
    expect(personRows(people, "z@x.com").map((r) => r.label)).toEqual(["השם של עידו", "השם של דפנה"]);
  });
});

describe("saveDisplayName", () => {
  it("saves a short name for a known person", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Edo Z" });
    expect(await saveDisplayName(db, "a@x.com", " עידו ")).toEqual({ ok: true, name: "עידו" });
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Edo Z", displayName: "עידו" });
  });
  it("an empty or blank name goes back to the Google first name", async () => {
    for (const raw of ["", "   "]) {
      const db = createMemoryDb();
      await db.repo<User>("users").set("a@x.com", { name: "Edo Z", displayName: "עידו", lastSeenAt: "2026-01-01T00:00:00.000Z" });
      expect(await saveDisplayName(db, "a@x.com", raw)).toEqual({ ok: true, name: "Edo" });
      const u = await db.repo<User>("users").get("a@x.com");
      expect(u?.displayName).toBeUndefined();
      expect(u?.lastSeenAt).toBe("2026-01-01T00:00:00.000Z");
    }
  });
  it("keeps the other fields when saving a name", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Edo Z", homeHidden: ["x"] });
    await saveDisplayName(db, "a@x.com", "עידו");
    expect((await db.repo<User>("users").get("a@x.com"))?.homeHidden).toEqual(["x"]);
  });
  it("rejects bad names and unknown people", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Edo Z" });
    for (const [raw, error] of [["a@b.com", "בלי @"], ["x".repeat(21), "עד 20 אותיות"]]) {
      expect(await saveDisplayName(db, "a@x.com", raw)).toEqual({ ok: false, error });
    }
    expect(await saveDisplayName(db, "nobody@x.com", "עידו")).toMatchObject({ ok: false });
  });
});
