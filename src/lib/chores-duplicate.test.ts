import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addChore, choreDuplicateText, findChoreDuplicate, normalizeChoreName, updateChore, type Chore } from "@/lib/chores";

const NOW = Date.parse("2026-12-17T08:00:00Z");
const input = (name: string) => ({ name, intervalDays: "2", effort: "tiny" });
const chore = (id: string, name: string) => ({ id, name }) as Chore;

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("normalizeChoreName", () => {
  it.each([
    ["כלים", "כלים"],
    ["  כלים  ", "כלים"],
    ["שטיפת   רצפה", "שטיפת רצפה"],
    ["\tשטיפת רצפה\n", "שטיפת רצפה"],
    ["Dishes", "dishes"],
    ["", ""],
  ])("%j -> %j", (raw, want) => expect(normalizeChoreName(raw)).toBe(want));
});

describe("findChoreDuplicate", () => {
  const all = [chore("a", "כלים"), chore("b", "שטיפת רצפה")];
  it.each([
    ["כלים", "", "a"],
    ["  כלים ", "", "a"],
    ["שטיפת   רצפה", "", "b"],
  ])("finds %j", (name, except, id) => expect(findChoreDuplicate(all, name, except)?.id).toBe(id));
  it("misses other names, empty, and itself", () => {
    expect(findChoreDuplicate(all, "כלי")).toBeUndefined();
    expect(findChoreDuplicate(all, "  ")).toBeUndefined();
    expect(findChoreDuplicate(all, "כלים", "a")).toBeUndefined();
  });
  it("text", () => expect(choreDuplicateText("  כלים ")).toBe("כלים כבר במטלות"));
});

describe("duplicate names are refused", () => {
  it.each(["מדיח", "  מדיח  ", "מ דיח".replace(" ", "")])("add %j", async (name) => {
    const db = getDb();
    const first = (await addChore(db, input("מדיח"), NOW)) as { ok: true; chore: Chore };
    const second = await addChore(db, input(name), NOW);
    expect(second).toEqual({ ok: false, errors: { name: "מדיח כבר במטלות" }, duplicate: { id: first.chore.id, name: "מדיח" } });
  });

  it("add refuses when the name only differs by inner spaces", async () => {
    const db = getDb();
    await addChore(db, input("שטיפת רצפה"), NOW);
    expect(await addChore(db, input("שטיפת   רצפה"), NOW)).toMatchObject({ ok: false, duplicate: { name: "שטיפת רצפה" } });
  });

  it("edit refuses another chore's name, but keeps its own", async () => {
    const db = getDb();
    const a = (await addChore(db, input("א"), NOW)) as { ok: true; chore: Chore };
    const b = (await addChore(db, input("ב"), NOW)) as { ok: true; chore: Chore };
    expect(await updateChore(db, b.chore.id, input(" א "))).toMatchObject({ ok: false, duplicate: { id: a.chore.id } });
    expect(await updateChore(db, b.chore.id, input("ב"))).toMatchObject({ ok: true });
  });
});
