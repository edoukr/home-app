import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { firstName, loadFirstNames, loadOtherUsers, recordSignIn, resolvePayer, type User } from "./users";

describe("firstName", () => {
  it("takes the first word", () => expect(firstName("  דנה  כהן ", "d@x.com")).toBe("דנה"));
  it("falls back to the email local part", () => {
    expect(firstName(undefined, "dana.k@x.com")).toBe("dana.k");
    expect(firstName(null, "a@x.com")).toBe("a");
    expect(firstName("  ", "b@x.com")).toBe("b");
  });
});

describe("recordSignIn", () => {
  it("upserts users/{email}", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", "Dana Cohen");
    await recordSignIn(db, "a@x.com", " Dana C ");
    expect(await db.repo<User>("users").list()).toEqual([{ id: "a@x.com", name: "Dana C" }]);
  });
  it("ignores a missing name", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", undefined);
    await recordSignIn(db, "a@x.com", "  ");
    expect(await db.repo<User>("users").list()).toEqual([]);
  });
});

describe("loadFirstNames", () => {
  it("maps emails to first names with fallback", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", "Dana Cohen");
    expect(await loadFirstNames(db, ["a@x.com", "bob@x.com", "a@x.com"])).toEqual({
      "a@x.com": "Dana",
      "bob@x.com": "bob",
    });
  });
});

describe("loadOtherUsers / resolvePayer", () => {
  it("lists everyone except me, with first names", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "me@x.com", "Me Self");
    await recordSignIn(db, "z@x.com", "Zed Z");
    await recordSignIn(db, "b@x.com", "Bob B");
    expect(await loadOtherUsers(db, "me@x.com")).toEqual([
      { email: "b@x.com", name: "Bob" },
      { email: "z@x.com", name: "Zed" },
    ]);
  });
  it("accepts only me or a known user", () => {
    const others = [{ email: "b@x.com", name: "Bob" }];
    expect(resolvePayer("me@x.com", "b@x.com", others)).toBe("b@x.com");
    expect(resolvePayer("me@x.com", "evil@x.com", others)).toBe("me@x.com");
    expect(resolvePayer("me@x.com", "", others)).toBe("me@x.com");
  });
});
