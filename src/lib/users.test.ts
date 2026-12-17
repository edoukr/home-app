import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { SEEN_EVERY_MINUTES, allowedPayer, cleanDisplayName, displayNameError, firstName, loadFirstNames, loadMyName, loadOtherUsers, loadPeople, recordSignIn, resolvePayer, touchLastSeen, userName, type User } from "./users";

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
  it("keeps the hidden home buttons and the theme", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "", homeHidden: ["voice"], theme: "dark" });
    await recordSignIn(db, "a@x.com", "Dana");
    expect(await db.repo<User>("users").get("a@x.com")).toEqual({ id: "a@x.com", name: "Dana", homeHidden: ["voice"], theme: "dark" });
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

describe("display name", () => {
  it("wins over the Google name, empty falls back", () => {
    expect(firstName("Edo Z", "e@x.com", " עידו ")).toBe("עידו");
    expect(firstName("Edo Z", "e@x.com", "  ")).toBe("Edo");
    expect(firstName("Edo Z", "e@x.com", null)).toBe("Edo");
    expect(userName({ id: "e@x.com", name: "", displayName: "עידו" })).toBe("עידו");
  });
  it("sign-in never overwrites it", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", "Edo Z");
    await db.repo<User>("users").update("a@x.com", { displayName: "עידו" });
    await recordSignIn(db, "a@x.com", "Edo Zed");
    expect(await db.repo<User>("users").get("a@x.com")).toMatchObject({ name: "Edo Zed", displayName: "עידו" });
  });
  it("loadFirstNames, loadOtherUsers, loadPeople and loadMyName use it", async () => {
    const db = createMemoryDb();
    await recordSignIn(db, "a@x.com", "Edo Z");
    await recordSignIn(db, "b@x.com", "Dana K");
    await db.repo<User>("users").update("a@x.com", { displayName: "עידו" });
    expect(await loadFirstNames(db, ["a@x.com", "b@x.com"])).toEqual({ "a@x.com": "עידו", "b@x.com": "Dana" });
    expect(await loadPeople(db)).toEqual([{ email: "a@x.com", name: "עידו" }, { email: "b@x.com", name: "Dana" }]);
    expect(await loadOtherUsers(db, "b@x.com")).toEqual([{ email: "a@x.com", name: "עידו" }]);
    expect(await loadMyName(db, "a@x.com", "Edo Z")).toBe("עידו");
    expect(await loadMyName(db, "b@x.com", "Dana K")).toBe("Dana");
    expect(await loadMyName(db, "b@x.com", undefined)).toBe("Dana");
    expect(await loadMyName(db, "new@x.com", undefined)).toBe("new");
  });
  it("displayNameError: one message per case", () => {
    expect(displayNameError("עידו")).toBeUndefined();
    expect(displayNameError("x".repeat(20))).toBeUndefined();
    expect(displayNameError("")).toBe("צריך שם");
    expect(displayNameError("  ")).toBe("צריך שם");
    expect(displayNameError("x".repeat(21))).toBe("עד 20 אותיות");
    expect(displayNameError("a@b.com")).toBe("בלי @");
  });
  it("cleanDisplayName: short, not empty, no @", () => {
    expect(cleanDisplayName("  עידו ")).toBe("עידו");
    for (const bad of ["", "  ", "x".repeat(21), "a@b.com"]) expect(cleanDisplayName(bad)).toBeUndefined();
  });
});
