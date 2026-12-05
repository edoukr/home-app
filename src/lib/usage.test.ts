import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Expense } from "@/lib/expenses";
import { logRun } from "@/lib/sync-log";
import type { User } from "@/lib/users";
import { MAX_VERTEX_DAYS, callsText, countVertexCall, failuresText, loadUsageView, periodStart, runsText } from "./usage";

describe("runsText and failuresText", () => {
  it("use the right Hebrew plural", () => {
    expect(runsText(1)).toBe("ריצה אחת");
    expect(runsText(3)).toBe("3 ריצות");
    expect(runsText(0)).toBe("0 ריצות");
    expect(failuresText(1)).toBe("כשל אחד");
    expect(failuresText(2)).toBe("2 כשלים");
  });
});

const NOW = new Date("2026-12-04T10:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3600_000);

function exp(paidBy: string, createdAt: Date, source?: Expense["source"]): Omit<Expense, "id"> {
  return { amount: 100, category: "אחר", note: "", date: "2026-12-04", paidBy, createdAt: createdAt.toISOString(), ...(source ? { source } : {}) };
}

describe("countVertexCall", () => {
  it("counts per day", async () => {
    const db = createMemoryDb();
    await countVertexCall(db, NOW);
    await countVertexCall(db, NOW);
    await countVertexCall(db, ago(48));
    expect(await db.repo("vertex-calls").list()).toEqual([
      { id: "2026-12-04", day: "2026-12-04", count: 2 },
      { id: "2026-12-02", day: "2026-12-02", count: 1 },
    ]);
  });
  it("never throws", async () => {
    const broken = {
      repo: () => ({
        mutate: async () => {
          throw new Error("down");
        },
      }),
    } as never;
    await expect(countVertexCall(broken, NOW)).resolves.toBeUndefined();
  });
});

describe("periodStart", () => {
  it("goes back one period", () => {
    expect(periodStart("24h", NOW)).toBe("2026-12-03T10:00:00.000Z");
    expect(periodStart("7d", NOW)).toBe("2026-11-27T10:00:00.000Z");
  });
});

describe("callsText", () => {
  it("one and many", () => {
    expect(callsText(1)).toBe("קריאה אחת");
    expect(callsText(1200)).toBe("1,200 קריאות");
  });
});

describe("loadUsageView", () => {
  it("is empty and calm with no data", async () => {
    const view = await loadUsageView(createMemoryDb(), "24h", NOW);
    expect(view).toEqual({
      expenseTotal: 0,
      bySource: [],
      byPerson: [],
      syncs: [
        { key: "riseup", label: "רייזאפ", runs: 0, failures: 0, lastSuccess: "עוד לא הצליח" },
        { key: "gmail", label: "מייל", runs: 0, failures: 0, lastSuccess: "עוד לא הצליח" },
      ],
      vertex: { total: 0, days: [] },
      people: [],
    });
  });

  it("counts expenses by source and person inside the period only", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana Cohen" });
    const repo = db.repo<Expense>("expenses");
    await repo.create(exp("a@x.com", ago(1)));
    await repo.create(exp("a@x.com", ago(2), "manual"));
    await repo.create(exp("b@x.com", ago(3), "riseup"));
    await repo.create(exp("b@x.com", ago(4), "gmail"));
    await repo.create(exp("b@x.com", ago(5), "riseup"));
    await repo.create(exp("a@x.com", ago(30), "riseup"));
    const view = await loadUsageView(db, "24h", NOW);
    expect(view.expenseTotal).toBe(5);
    expect(view.bySource).toEqual([
      { key: "manual", label: "ידני", count: 2 },
      { key: "riseup", label: "רייזאפ", count: 2 },
      { key: "gmail", label: "מייל", count: 1 },
    ]);
    expect(view.byPerson).toEqual([
      { key: "b@x.com", label: "b", count: 3 },
      { key: "a@x.com", label: "Dana", count: 2 },
    ]);
    expect((await loadUsageView(db, "7d", NOW)).expenseTotal).toBe(6);
  });

  it("summarises runs: count, failures, last success (even before the period)", async () => {
    const db = createMemoryDb();
    const run = (source: "riseup" | "gmail", hours: number, result: "ok" | "error" | "off") =>
      logRun(db, { source, startedAt: ago(hours), finishedAt: ago(hours), result });
    await run("riseup", 1, "error");
    await run("riseup", 2, "ok");
    await run("riseup", 3, "off");
    await run("gmail", 30, "ok");
    const view = await loadUsageView(db, "24h", NOW);
    expect(view.syncs).toEqual([
      { key: "riseup", label: "רייזאפ", runs: 2, failures: 1, lastSuccess: "לפני 2 שעות" },
      { key: "gmail", label: "מייל", runs: 0, failures: 0, lastSuccess: "אתמול 06:00" },
    ]);
  });

  it("lists Vertex calls per day, newest first, capped", async () => {
    const db = createMemoryDb();
    for (let i = 0; i < 12; i++) await countVertexCall(db, ago(i * 24));
    await countVertexCall(db, NOW);
    const view = await loadUsageView(db, "30d", NOW);
    expect(view.vertex.total).toBe(13);
    expect(view.vertex.days).toHaveLength(MAX_VERTEX_DAYS);
    expect(view.vertex.days[0]).toEqual({ day: "2026-12-04", count: 2 });
    expect((await loadUsageView(db, "24h", NOW)).vertex.total).toBe(3);
  });

  it("shows when each person opened the app", async () => {
    const db = createMemoryDb();
    await db.repo<User>("users").set("a@x.com", { name: "Dana Cohen", lastSeenAt: ago(0.5).toISOString() });
    await db.repo<User>("users").set("b@x.com", { name: "Bob" });
    expect((await loadUsageView(db, "24h", NOW)).people).toEqual([
      { key: "a@x.com", label: "Dana", text: "לפני 30 דק׳" },
      { key: "b@x.com", label: "Bob", text: "עוד לא נפתח" },
    ]);
  });
});
