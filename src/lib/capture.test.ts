import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { listMonthExpenses } from "@/lib/expenses";
import {
  amountText,
  audioType,
  CAPTURE_ERRORS,
  isEmptyCapture,
  MAX_AUDIO_BYTES,
  MAX_EXPENSES,
  MAX_ITEMS,
  parseCapture,
  savedText,
  saveCapture,
  understandAudio,
} from "./capture";
import { ONE_OFFS, type OneOff } from "./shopping";
import haFixture from "./fixtures/ha-states.json";
import type { HaState } from "./ha";
import { buildView } from "./smart-home";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("amountText: how the model (or a person) may write an amount", () => {
  it.each<[unknown, string]>([
    [40, "40"],
    ["40", "40"],
    ["40.5", "40.5"],
    ["40,5", "40.5"],
    [12.5, "12.5"],
    [35.05, "35.05"],
    ["1,234.50", "1234.5"],
    ["1,234", "1234"],
    ["₪40", "40"],
    ["40 ₪", "40"],
    ["40 שקל", "40"],
    ["40 שקלים", "40"],
    ["40 ש״ח", "40"],
    ['40 ש"ח', "40"],
    ["40 שח", "40"],
    ["40 NIS", "40"],
    ["40 ILS", "40"],
    [" 40 ", "40"],
    [0.5, "0.5"],
    ["0.50", "0.5"],
    ["½", ""],
    ["1/2", ""],
    ["חצי", ""],
    ["ארבעים", ""],
    ["", ""],
    ["abc", ""],
    [0, ""],
    [-5, ""],
    [null, ""],
    [undefined, ""],
    [{}, ""],
    [1e9, ""],
  ])("%j -> %j", (input, want) => {
    expect(amountText(input)).toBe(want);
  });
});

describe("parseCapture", () => {
  it("keeps good items and expenses", () => {
    expect(parseCapture({ items: ["חלב"], expenses: [{ amount: 40, category: "מכולת", note: "שוק, מזומן" }] })).toEqual({
      items: ["חלב"],
      expenses: [{ amount: "40", category: "מכולת", note: "שוק, מזומן" }],
    });
  });
  it("cleans spaces, drops empty and duplicate items (any case)", () => {
    expect(parseCapture({ items: ["  חלב   3% ", "", "חלב 3%", "Milk", "milk", 5, null] }).items).toEqual(["חלב 3%", "Milk"]);
  });
  it("uses the fallback category for an unknown or missing one and drops expenses without a usable amount", () => {
    const c = parseCapture({
      expenses: [{ amount: "10", category: "משהו", note: 7 }, { amount: "x", category: "מכולת" }, { amount: 5 }, "junk", null],
    });
    expect(c.expenses).toEqual([
      { amount: "10", category: "אחר", note: "" },
      { amount: "5", category: "אחר", note: "" },
    ]);
  });
  it("limits counts and lengths", () => {
    const c = parseCapture({
      items: Array.from({ length: 30 }, (_, i) => `פריט ${i}`),
      expenses: Array.from({ length: 30 }, () => ({ amount: 1, category: "אחר", note: "x".repeat(500) })),
    });
    expect(c.items).toHaveLength(MAX_ITEMS);
    expect(c.expenses).toHaveLength(MAX_EXPENSES);
    expect(c.expenses[0].note).toHaveLength(200);
    expect(parseCapture({ items: ["א".repeat(200)] }).items[0]).toHaveLength(80);
  });
  it.each([null, undefined, "text", 5, [], { items: "חלב", expenses: "40" }])("%j is an empty capture", (raw) => {
    expect(isEmptyCapture(parseCapture(raw))).toBe(true);
  });
});

describe("audioType", () => {
  it.each<[string | null | undefined, string | undefined]>([
    ["audio/webm", "audio/webm"],
    ["audio/webm;codecs=opus", "audio/webm"],
    ["Audio/MP4; codecs=mp4a.40.2", "audio/mp4"],
    ["audio/x-m4a", "audio/x-m4a"],
    ["audio/ogg", "audio/ogg"],
    ["video/mp4", undefined],
    ["text/plain", undefined],
    ["", undefined],
    [null, undefined],
    [undefined, undefined],
  ])("%j -> %j", (input, want) => {
    expect(audioType(input)).toBe(want);
  });
});

describe("understandAudio", () => {
  const bytes = new Uint8Array([1, 2, 3]).buffer;
  it("sends the audio to the model and returns what it understood", async () => {
    const model = vi.fn(async () => ({ items: ["חלב"], expenses: [{ amount: 40, category: "מכולת", note: "שוק" }] }));
    const r = await understandAudio(model, bytes, "audio/webm;codecs=opus");
    expect(r).toEqual({ status: 200, body: { items: ["חלב"], expenses: [{ amount: "40", category: "מכולת", note: "שוק" }] } });
    expect(model).toHaveBeenCalledWith(expect.stringContaining("Hebrew"), "audio/webm", "AQID");
  });
  it("refuses other types and big files without calling the model", async () => {
    const model = vi.fn();
    expect((await understandAudio(model, bytes, "image/png")).status).toBe(415);
    expect((await understandAudio(model, new ArrayBuffer(MAX_AUDIO_BYTES + 1), "audio/webm")).status).toBe(413);
    expect(await understandAudio(model, new ArrayBuffer(0), "audio/webm")).toEqual({ status: 200, body: { error: CAPTURE_ERRORS.empty } });
    expect(model).not.toHaveBeenCalled();
  });
  it("says so when nothing was understood or the model fails", async () => {
    expect(await understandAudio(async () => ({ items: [], expenses: [] }), bytes, "audio/mp4")).toEqual({ status: 200, body: { error: CAPTURE_ERRORS.empty } });
    expect(
      await understandAudio(async () => {
        throw new Error("gemini 500");
      }, bytes, "audio/mp4"),
    ).toEqual({ status: 502, body: { error: CAPTURE_ERRORS.failed } });
  });
  it("logs the model error message when the model fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await understandAudio(async () => {
      throw new Error("gemini 500");
    }, bytes, "audio/mp4");
    await understandAudio(async () => {
      throw "plain";
    }, bytes, "audio/mp4");
    expect(log).toHaveBeenCalledWith("capture: model call failed", "gemini 500");
    expect(log).toHaveBeenCalledWith("capture: model call failed", "plain");
    log.mockRestore();
  });
});

describe("understandAudio with the house", () => {
  const bytes = new Uint8Array([1, 2, 3]).buffer;
  const house = {
    view: buildView(haFixture as HaState[], new Date("2026-12-02T10:00:00Z")),
    env: { HA_URL: "http://ha", HA_TOKEN: "t" },
    fetchFn: vi.fn(async () => new Response("[]")),
  };

  it("gives the model the devices and runs house commands at once, with an undo", async () => {
    const model = vi.fn(async () => ({ items: [], expenses: [], home: [{ kind: "light.off", entity: "light.balcony" }] }));
    const r = await understandAudio(model, bytes, "audio/mp4", house);
    expect(model).toHaveBeenCalledWith(expect.stringContaining("light.balcony | עוד | Balcony"), "audio/mp4", "AQID");
    expect(r).toEqual({
      status: 200,
      body: { items: [], expenses: [], home: { lines: ["עוד, Balcony: כבה"], undo: [{ kind: "light.on", entity: "light.balcony" }], error: "" } },
    });
    expect(house.fetchFn).toHaveBeenCalledTimes(1);
  });

  it("keeps shopping for review when nothing is about the house, and is empty when nothing at all", async () => {
    const r = await understandAudio(async () => ({ items: ["חלב"], expenses: [] }), bytes, "audio/mp4", house);
    expect(r.body).toEqual({ items: ["חלב"], expenses: [] });
    const empty = await understandAudio(async () => ({ items: [], expenses: [], home: [{ kind: "light.off", entity: "light.nowhere" }] }), bytes, "audio/mp4", house);
    expect(empty.body).toEqual({ error: CAPTURE_ERRORS.empty });
  });

  it("uses the real env and fetch when none are given", async () => {
    const before = { ...process.env };
    delete process.env.HA_URL;
    delete process.env.HA_TOKEN;
    const r = await understandAudio(async () => ({ home: [{ kind: "light.off", entity: "light.balcony" }] }), bytes, "audio/mp4", { view: house.view });
    expect((r.body as { home: { error: string } }).home.error).toBe("הבית לא ענה. אפשר לנסות שוב");
    process.env = before;
  });
});

describe("saveCapture", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  it("puts items on the list and expenses under the person who spoke", async () => {
    const db = getDb();
    const r = await saveCapture(
      db,
      { items: ["חלב", "לחם"], expenses: [{ amount: "40", category: "מכולת", note: "שוק, מזומן" }] },
      "dana@example.com",
      "דנה",
      now,
    );
    expect(r).toEqual({ ok: true, items: 2, expenses: 1 });
    const lines = await db.repo<OneOff>(ONE_OFFS).list();
    expect(lines.map((l) => [l.name, l.addedBy]).sort()).toEqual([["חלב", "דנה"], ["לחם", "דנה"]]);
    const expenses = await listMonthExpenses(db, "2026-12");
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ amount: 4000, category: "מכולת", note: "שוק, מזומן", paidBy: "dana@example.com" });
  });
  it("saves only items, or only expenses", async () => {
    expect(await saveCapture(getDb(), { items: ["חלב"] }, "a@b.c", "א", now)).toEqual({ ok: true, items: 1, expenses: 0 });
    expect(await saveCapture(getDb(), { expenses: [{ amount: "5", category: "אחר", note: "" }] }, "a@b.c", "א", now)).toEqual({ ok: true, items: 0, expenses: 1 });
  });
  it("refuses an empty or junk request", async () => {
    expect(await saveCapture(getDb(), { items: [""] }, "a@b.c", "א", now)).toEqual({ ok: false, error: CAPTURE_ERRORS.empty });
    expect(await saveCapture(getDb(), "junk", "a@b.c", "א", now)).toEqual({ ok: false, error: CAPTURE_ERRORS.empty });
  });
  it("defaults the time to now", async () => {
    expect((await saveCapture(getDb(), { items: ["חלב"] }, "a@b.c", "א")).ok).toBe(true);
  });
});

describe("savedText", () => {
  it.each([
    [{ items: 1, expenses: 0 }, "נשמר: פריט אחד ברשימת הקניות"],
    [{ items: 3, expenses: 0 }, "נשמר: 3 פריטים ברשימת הקניות"],
    [{ items: 0, expenses: 1 }, "נשמר: הוצאה אחת"],
    [{ items: 0, expenses: 2 }, "נשמר: 2 הוצאות"],
    [{ items: 1, expenses: 1 }, "נשמר: פריט אחד ברשימת הקניות והוצאה אחת"],
  ])("%j", (r, want) => {
    expect(savedText(r)).toBe(want);
  });
});
