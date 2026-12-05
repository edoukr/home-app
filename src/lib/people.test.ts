import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { saveDisplayName } from "./people";
import { DISPLAY_NAME_ERROR, type User } from "./users";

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
    expect(await saveDisplayName(db, "a@x.com", "a@b.com")).toEqual({ ok: false, error: DISPLAY_NAME_ERROR });
    expect(await saveDisplayName(db, "nobody@x.com", "עידו")).toMatchObject({ ok: false });
  });
});
