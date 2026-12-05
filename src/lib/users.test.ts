import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { SEEN_EVERY_MINUTES, allowedPayer, firstName, loadFirstNames, loadOtherUsers, recordSignIn, resolvePayer, touchLastSeen, type User } from "./users";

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
  it("on an edit, keeps the old payer unless the request is me or a known user", () => {
    const others = [{ email: "b@x.com", name: "Bob" }];
    expect(allowedPayer("me@x.com", "b@x.com", others)).toBe("b@x.com");
    expect(allowedPayer("me@x.com", "me@x.com", others)).toBe("me@x.com");
    expect(allowedPayer("me@x.com", "evil@x.com", others)).toBe("");
    expect(allowedPayer("me@x.com", "", others)).toBe("");
  });
});

describe("touchLastSeen", () => {
  const t0 = new Date("2026-12-04T10:00:00Z");
  it("creates the user when unknown and keeps the time on the next sign-in", async () => {
    const db = createMemoryDb();
    await touchLastSeen(db, "a@x.com", t0);
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "", lastSeenAt: t0.toISOString() });
    await recordSignIn(db, "a@x.com", "Dana Cohen");
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Dana Cohen", lastSeenAt: t0.toISOString() });
  });
  it("writes at most once per few minutes", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", "Dana");
    await touchLastSeen(db, "a@x.com", t0);
    await touchLastSeen(db, "a@x.com", new Date(t0.getTime() + 60_000));
    expect((await db.repo<User>("users").get("a@x.com"))?.lastSeenAt).toBe(t0.toISOString());
    const later = new Date(t0.getTime() + SEEN_EVERY_MINUTES * 60_000);
    await touchLastSeen(db, "a@x.com", later);
    expect((await db.repo<User>("users").get("a@x.com"))?.lastSeenAt).toBe(later.toISOString());
  });
  it("ignores a missing email and swallows db errors", async () => {
    const db = createMemoryDb();
    await touchLastSeen(db, undefined, t0);
    expect(await db.repo<User>("users").list()).toEqual([]);
    const broken = {
      repo: () => ({
        get: async () => {
          throw new Error("down");
        },
      }),
    } as never;
    await expect(touchLastSeen(broken, "a@x.com", t0)).resolves.toBeUndefined();
  });
});
