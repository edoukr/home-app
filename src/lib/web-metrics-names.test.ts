import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { User } from "@/lib/users";
import { loadLabelNames, userLabel } from "./web-metrics";

describe("loadLabelNames", () => {
  it("maps stored labels to app names and keeps unknown ones", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("ido.x@example.com", { name: "Ido Full", displayName: "עידו" });
    await db.repo<User>("users").set("dana@example.com", { name: "Dana Z" });
    const nameOf = await loadLabelNames(db);
    expect(nameOf(userLabel("ido.x@example.com"))).toBe("עידו");
    expect(nameOf("dana")).toBe("Dana");
    expect(nameOf("gone")).toBe("gone");
  });

  it("first user wins when two emails share a prefix", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("sam@a.com", { name: "Sam One" });
    await db.repo<User>("users").set("sam@b.com", { name: "Sam Two" });
    expect((await loadLabelNames(db))("sam")).toBe("Sam");
  });
});
