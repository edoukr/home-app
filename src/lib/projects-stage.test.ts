import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  addProject,
  addProjectCost,
  addProjectItem,
  advanceStage,
  cardLine,
  cardParts,
  decodeStageState,
  DEFAULT_STATUS,
  droppedDatesText,
  stageMovedText,
  getProject,
  homeProjectsText,
  ideasText,
  listProjectItems,
  loadProjectSummaries,
  nextStage,
  openItemsText,
  statusLine,
  type Project,
} from "./projects";
import { loadSections } from "./shopping";

const T0 = new Date("2026-12-05T10:00:00Z");
const project = (id: string, over: Partial<Project> = {}): Project => ({
  id,
  name: id,
  status: "רעיון",
  note: "",
  stageDates: {},
  budget: null,
  createdAt: "2026-01-01T00:00:00Z",
  ...over,
});

describe("new projects start active", () => {
  it("defaults to בעבודה", () => {
    expect(DEFAULT_STATUS).toBe("בעבודה");
  });
  it("home tile counts ideas instead of saying there is no project", () => {
    expect(ideasText(1)).toBe("רעיון אחד");
    expect(ideasText(3)).toBe("3 רעיונות");
    expect(homeProjectsText([project("a"), project("b")], [])).toBe("2 רעיונות");
    expect(homeProjectsText([], [])).toBe("אין פרויקט פעיל");
    expect(homeProjectsText([project("a", { status: "הושלם" })], [])).toBe("אין פרויקט פעיל");
  });
});

describe("stage button", () => {
  it("names the next stage", () => {
    expect(nextStage("רעיון")).toEqual({ stage: "בעבודה", label: "התחלנו" });
    expect(nextStage("בעבודה")).toEqual({ stage: "הושלם", label: "סיימנו" });
    expect(nextStage("הושלם")).toBeUndefined();
  });
  it("status line shows the date when there is one", () => {
    expect(statusLine(project("a", { status: "בעבודה", stageDates: { בעבודה: "2026-12-05" } }))).toBe("בעבודה מאז 05/12");
    expect(statusLine(project("a", { status: "בעבודה" }))).toBe("בעבודה");
  });
  it.each([
    ["2026-12-13", "הושלם היום"],
    ["2026-12-12", "הושלם אתמול"],
    ["2026-12-01", "הושלם ב־01/12/2026"],
  ])("finished on %s reads %s", (date, text) => {
    const p = project("a", { status: "הושלם", stageDates: { הושלם: date } });
    expect(statusLine(p, "2026-12-13")).toBe(text);
  });
  it("finished without today uses the full date", () => {
    expect(statusLine(project("a", { status: "הושלם", stageDates: { הושלם: "2026-12-01" } }))).toBe("הושלם ב־01/12/2026");
  });
  it("says what is left open", () => {
    expect(openItemsText({ openTasks: 0, toBuy: 0 })).toBe("");
    expect(openItemsText({ openTasks: 1, toBuy: 1 })).toBe("נשארו משימה אחת ופריט אחד לקנות");
    expect(openItemsText({ openTasks: 8, toBuy: 1 })).toBe("נשארו 8 משימות ופריט אחד לקנות");
    expect(openItemsText({ openTasks: 1, toBuy: 10 })).toBe("נשארו משימה אחת ו-10 דברים לקנות");
    expect(openItemsText({ openTasks: 7, toBuy: 10 })).toBe("נשארו 7 משימות ו-10 דברים לקנות");
    expect(openItemsText({ openTasks: 0, toBuy: 1 })).toBe("נשארו פריט אחד לקנות");
    expect(openItemsText({ openTasks: 3, toBuy: 0 })).toBe("נשארו 3 משימות");
  });
  it("toast after a move", () => {
    expect(stageMovedText("הושלם")).toBe("הפרויקט הושלם");
    expect(stageMovedText("בעבודה")).toBe("התחלנו לעבוד על הפרויקט");
    expect(stageMovedText("רעיון")).toBe("הפרויקט חזר לרעיון");
  });
  it("toast after a move back names the dropped stages", () => {
    expect(droppedDatesText(["בעבודה"])).toBe("נשמר. התאריך של שלב ״בעבודה״ נמחק");
    expect(droppedDatesText(["בעבודה", "הושלם"])).toBe("נשמר. התאריכים של השלבים ״בעבודה״, ״הושלם״ נמחקו");
  });
});

describe("cardLine", () => {
  const counts = { openTasks: 2, toBuy: 3 };
  it("active: next, to buy, money", () => {
    const p = project("a", { status: "בעבודה", budget: 250000 });
    expect(cardLine({ project: p, counts, next: "ללטש", spent: 225000, planned: 10000 })).toBe("הבא: ללטש · 3 לקנות · ₪2,250 / ₪2,500 · עוד ₪100");
    expect(cardLine({ project: p, counts, next: "ללטש", spent: 225000, planned: null })).toBe("הבא: ללטש · 3 לקנות · ₪2,250 / ₪2,500");
  });
  it("parts keep each money part whole", () => {
    const p = project("a", { status: "בעבודה", budget: 250000 });
    expect(cardParts({ project: p, counts, next: "ללטש", spent: 225000, planned: 10000 })).toEqual(["הבא: ללטש", "3 לקנות", "₪2,250 / ₪2,500", "עוד ₪100"]);
    expect(cardParts({ project: project("a", { status: "הושלם", budget: 100000 }), counts, next: "x", spent: 50000, planned: 1 })).toEqual(["₪500 / ₪1,000"]);
  });
  it("active without anything", () => {
    expect(cardLine({ project: project("a", { status: "בעבודה" }), counts: { openTasks: 0, toBuy: 0 }, next: undefined, spent: 0, planned: null })).toBe("");
  });
  it("idea: first task only", () => {
    expect(cardLine({ project: project("a", { budget: 1000 }), counts, next: "לתכנן", spent: 0, planned: 500 })).toBe("הבא: לתכנן");
  });
  it("done: no next, nothing left to buy", () => {
    expect(cardLine({ project: project("a", { status: "הושלם", budget: 100000 }), counts, next: "ללטש", spent: 50000, planned: 700 })).toBe("₪500 / ₪1,000");
  });
});

describe("advanceStage", () => {
  async function setup(status: string) {
    const db = createMemoryDb();
    const added = await addProject(db, { name: "חדר", status }, T0);
    if (!added.ok) throw new Error("project");
    const id = added.project.id;
    await addProjectItem(db, id, "task", { text: "ללטש" }, T0);
    await addProjectItem(db, id, "buy", { text: "צבע", price: "100" }, T0);
    return { db, id };
  }

  it("moves an idea to בעבודה with today's date and an undo", async () => {
    const { db, id } = await setup("רעיון");
    const r = await advanceStage(db, id, false, T0, "a@x.com");
    expect(r).toMatchObject({ ok: true, label: "התחלנו" });
    const p = await getProject(db, id);
    expect(p?.status).toBe("בעבודה");
    expect(p?.stageDates["בעבודה"]).toBe("2026-12-05");
    if (r.ok) expect(decodeStageState(r.undo)?.status).toBe("רעיון");
  });

  it("a repeated tap for the same stage (from) does nothing", async () => {
    const { db, id } = await setup("רעיון");
    expect(await advanceStage(db, id, false, T0, "", "רעיון")).toMatchObject({ ok: true, label: "התחלנו" });
    expect(await advanceStage(db, id, false, T0, "", "רעיון")).toEqual({ ok: false });
    expect((await getProject(db, id))?.status).toBe("בעבודה");
    expect(await advanceStage(db, id, false, T0, "", "בעבודה")).toMatchObject({ ok: true, label: "סיימנו" });
  });

  it("finishing keeps open items unless asked", async () => {
    const { db, id } = await setup("בעבודה");
    expect(await advanceStage(db, id, false, T0)).toMatchObject({ ok: true, label: "סיימנו" });
    expect((await listProjectItems(db, id)).filter((i) => !i.done)).toHaveLength(2);
  });

  it("finishing with markAll ticks tasks only; the unbought item is not counted as spent", async () => {
    const { db, id } = await setup("בעבודה");
    expect((await loadSections(db)).flatMap((s) => JSON.stringify(s)).join("")).toContain("צבע");
    await advanceStage(db, id, true, T0);
    const all = await listProjectItems(db, id);
    expect(all.filter((i) => i.kind === "task").every((i) => i.done)).toBe(true);
    expect(all.filter((i) => i.kind === "buy").every((i) => !i.done)).toBe(true);
    expect(JSON.stringify(await loadSections(db))).not.toContain("צבע");
    const { done } = await loadProjectSummaries(db);
    expect(done[0].spent).toBe(0);
  });

  it("summaries count typed costs of their own project", async () => {
    const { db, id } = await setup("בעבודה");
    await addProjectCost(db, id, { text: "שכר", amount: "50" }, T0);
    const { active } = await loadProjectSummaries(db);
    expect(active[0].spent).toBe(5000);
  });

  it("done projects' open items leave the shopping list", async () => {
    const { db, id } = await setup("בעבודה");
    await advanceStage(db, id, false, T0);
    expect(JSON.stringify(await loadSections(db))).not.toContain("צבע");
  });

  it("does nothing for done or missing projects", async () => {
    const { db, id } = await setup("בעבודה");
    await advanceStage(db, id, false, T0);
    expect(await advanceStage(db, id, false, T0)).toEqual({ ok: false });
    expect(await advanceStage(db, "nope", false, T0)).toEqual({ ok: false });
  });
});
