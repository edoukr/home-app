import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { saveDisplayName } from "./people";
import type { User } from "./users";

describe("saveDisplayName", () => {
  it("saves a short name for a known person", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Edo Z" });
    expect(await saveDisplayName(db, "a@x.com", " עידו ")).toEqual({ ok: true, name: "עידו" });
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Edo Z", displayName: "עידו" });
  });
  it("rejects bad names and unknown people", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Edo Z" });
    for (const [raw, error] of [["a@b.com", "בלי @"], ["", "צריך שם"], ["   ", "צריך שם"], ["x".repeat(21), "עד 20 אותיות"]]) {
      expect(await saveDisplayName(db, "a@x.com", raw)).toEqual({ ok: false, error });
    }
    expect(await saveDisplayName(db, "nobody@x.com", "עידו")).toMatchObject({ ok: false });
  });
});
