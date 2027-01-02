import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { addProject, addProjectItem, advanceStage, FINISHED_BUY_ERROR, listProjectItems } from "@/lib/projects";

const T0 = new Date("2026-12-05T10:00:00Z");

describe("to-buy items on a finished project (#1814)", () => {
  it("refuses a to-buy item with a short line; tasks and in-progress buys are accepted", async () => {
    const db = createMemoryDb();
    const added = await addProject(db, { name: "גינת תבלינים", status: "בעבודה" }, T0);
    if (!added.ok) throw new Error("setup");
    const id = added.project.id;
    expect(await addProjectItem(db, id, "buy", { text: "אדמה" }, T0)).toMatchObject({ ok: true });
    await advanceStage(db, id, false, T0);
    const before = (await listProjectItems(db, id)).length;
    expect(await addProjectItem(db, id, "buy", { text: "שתילי בזיליקום", price: "40" }, T0)).toEqual({
      ok: false,
      errors: { text: FINISHED_BUY_ERROR },
    });
    expect(FINISHED_BUY_ERROR).toBe("הפרויקט הושלם. כדי לקנות, מחזירים אותו לעבודה");
    expect(await listProjectItems(db, id)).toHaveLength(before);
    expect(await addProjectItem(db, id, "task", { text: "לנקות" }, T0)).toMatchObject({ ok: true });
  });
});
