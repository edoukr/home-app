import { beforeEach, describe, expect, it, vi } from "vitest";
import { COLLECTION as AUDIT, type AuditEvent } from "./audit";
import { getDb, resetDb } from "./db";
import { addProject, addProjectItem } from "./projects";
import {
  addedText,
  addRepair,
  deleteRepair,
  ERRORS,
  fixRepair,
  getRepair,
  listOpenRepairs,
  loadServiceExtras,
  updateRepair,
  validateRepair,
} from "./repairs";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const A = "a@example.com";
const events = async () => getDb().repo<AuditEvent>(AUDIT).list();

describe("validateRepair", () => {
  it.each([
    [{ name: "דלת חדר שינה חורקת" }, "דלת חדר שינה חורקת", ""],
    [{ name: "  ברז   דולף ", note: " במטבח " }, "ברז דולף", "במטבח"],
    [{ name: "leaky tap", note: "under the sink" }, "leaky tap", "under the sink"],
    [{ name: "x".repeat(60) }, "x".repeat(60), ""],
  ])("accepts %j", (input, name, note) => {
    expect(validateRepair(input)).toEqual({ ok: true, value: { name, note } });
  });

  it.each([
    [{}, { name: ERRORS.name }],
    [{ name: "   " }, { name: ERRORS.name }],
    [{ name: "x".repeat(61) }, { name: ERRORS.name }],
    [{ name: "ok", note: "y".repeat(301) }, { note: ERRORS.note }],
    [{ note: "y".repeat(301) }, { name: ERRORS.name, note: ERRORS.note }],
  ])("refuses %j", (input, errors) => {
    expect(validateRepair(input)).toEqual({ ok: false, errors });
  });
});

describe("addedText", () => {
  it.each([
    [Date.UTC(2026, 11, 8, 10), "נוסף 08/12"],
    [Date.UTC(2026, 0, 3, 12), "נוסף 03/01"],
    // 22:30 UTC is already the next day in Israel.
    [Date.UTC(2026, 11, 8, 22, 30), "נוסף 09/12"],
  ])("%s", (at, text) => {
    expect(addedText(at)).toBe(text);
  });
});

describe("repairs", () => {
  it("adds, lists oldest first, and audits", async () => {
    const db = getDb();
    const b = await addRepair(db, { name: "ברז" }, 2000, A);
    const a = await addRepair(db, { name: "דלת", note: "חורקת" }, 1000, A);
    expect(b.ok && a.ok).toBe(true);
    expect((await listOpenRepairs(db)).map((r) => r.name)).toEqual(["דלת", "ברז"]);
    expect((await events()).filter((e) => e.section === "repairs" && e.action === "add")).toHaveLength(2);
  });

  it("lists repairs added at the same time in a steady order", async () => {
    const db = getDb();
    await addRepair(db, { name: "א" }, 1000);
    await addRepair(db, { name: "ב" }, 1000);
    await addRepair(db, { name: "ג" }, 1000);
    const ids = (await listOpenRepairs(db)).map((r) => r.id);
    expect(ids).toEqual([...ids].sort());
  });

  it("refuses a bad add", async () => {
    expect(await addRepair(getDb(), { name: "" })).toEqual({ ok: false, errors: { name: ERRORS.name } });
    expect(await listOpenRepairs(getDb())).toEqual([]);
  });

  it("writes no audit event without an actor", async () => {
    await addRepair(getDb(), { name: "ברז" }, 1);
    expect(await events()).toEqual([]);
  });

  it("edits and records only what changed", async () => {
    const db = getDb();
    const r = await addRepair(db, { name: "ברז", note: "" }, 1, A);
    if (!r.ok || !("repair" in r)) throw new Error("add failed");
    const id = r.repair.id;
    const same = await updateRepair(db, id, { name: "ברז", note: "" }, A);
    expect(same.ok).toBe(true);
    expect((await events()).filter((e) => e.action === "edit")).toHaveLength(0);
    await updateRepair(db, id, { name: "ברז במטבח", note: "דולף" }, A);
    await updateRepair(db, id, { name: "ברז במטבח", note: "" }, A);
    const edits = (await events()).filter((e) => e.action === "edit");
    expect(edits.map((e) => e.changes.map((c) => c.field))).toEqual(expect.arrayContaining([["name", "note"], ["note"]]));
    expect((await getRepair(db, id))?.name).toBe("ברז במטבח");
  });

  it("edit: bad input and missing repair", async () => {
    const db = getDb();
    expect(await updateRepair(db, "nope", { name: "" })).toEqual({ ok: false, errors: { name: ERRORS.name } });
    expect(await updateRepair(db, "nope", { name: "x" })).toEqual({ ok: false, notFound: true });
  });

  it("fixed repairs leave the list and cannot be edited or fixed again", async () => {
    const db = getDb();
    const r = await addRepair(db, { name: "ברז" }, 1, A);
    if (!r.ok || !("repair" in r)) throw new Error("add failed");
    expect(await fixRepair(db, r.repair.id, 5, A)).toBe(true);
    expect(await listOpenRepairs(db)).toEqual([]);
    expect(await getRepair(db, r.repair.id)).toBeUndefined();
    expect(await fixRepair(db, r.repair.id, 6, A)).toBe(false);
    expect(await updateRepair(db, r.repair.id, { name: "x" })).toEqual({ ok: false, notFound: true });
    expect((await events()).some((e) => e.action === "done" && e.label === "ברז")).toBe(true);
  });

  it("deletes (also a missing one) and audits", async () => {
    const db = getDb();
    const r = await addRepair(db, { name: "ברז" }, 1, A);
    if (!r.ok || !("repair" in r)) throw new Error("add failed");
    await deleteRepair(db, r.repair.id, A);
    await deleteRepair(db, r.repair.id, A);
    expect(await listOpenRepairs(db)).toEqual([]);
    expect((await events()).filter((e) => e.action === "delete")).toHaveLength(1);
  });

  it("uses the clock when none is given", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00Z") });
    try {
      const r = await addRepair(getDb(), { name: "ברז" });
      expect(r.ok && "repair" in r && r.repair.createdAt).toBe(Date.parse("2026-12-08T10:00:00Z"));
      if (r.ok && "repair" in r) {
        expect(await fixRepair(getDb(), r.repair.id)).toBe(true);
        expect((await getDb().repo<{ id: string; fixedAt: number }>("repairs").get(r.repair.id))?.fixedAt).toBe(Date.parse("2026-12-08T10:00:00Z"));
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("loadServiceExtras", () => {
  it("is empty on a new house", async () => {
    expect(await loadServiceExtras(getDb())).toEqual({ repairs: [], projects: [], projectTotal: 0 });
  });

  it("lists repairs and at most 2 active projects, with the total", async () => {
    const db = getDb();
    await addRepair(db, { name: "ברז", note: "דולף" }, Date.UTC(2026, 11, 8, 10));
    for (const name of ["אמבטיה", "גינה", "סלון"]) await addProject(db, { name, status: "בעבודה" });
    await addProject(db, { name: "רעיון למרפסת", status: "רעיון" });
    const gan = (await db.repo<{ id: string; name: string }>("projects").list()).find((p) => p.name === "אמבטיה")!;
    await addProjectItem(db, gan.id, "task", { text: "למדוד" });
    await addProjectItem(db, gan.id, "task", { text: "לתלות" });
    await addProjectItem(db, gan.id, "buy", { text: "צבע" });
    const x = await loadServiceExtras(db);
    expect(x.repairs).toEqual([{ id: expect.any(String), name: "ברז", note: "דולף", added: "נוסף 08/12" }]);
    expect(x.projectTotal).toBe(3);
    expect(x.projects).toHaveLength(2);
    expect(x.projects.find((p) => p.name === "אמבטיה")?.line).toBe("2 משימות פתוחות · פריט אחד לקנות");
  });
});
