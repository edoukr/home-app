import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { listMonthExpenses } from "@/lib/expenses";
import { addItem, listItems } from "@/lib/inventory";
import { COLLECTION as AUDIT, type AuditEvent } from "@/lib/audit";
import { isLikelyDuplicate } from "@/lib/riseup";
import { COLLECTION as RECEIPTS, type PhotoReceipt } from "@/lib/receipt-history";
import {
  fitSize,
  matchPantry,
  MAX_PHOTO_BYTES,
  parsePhoto,
  PHOTO_ERRORS,
  photoSavedText,
  photoType,
  savePhotoReceipt,
  understandPhoto,
} from "./receipt-photo";

const NOW = new Date("2026-03-10T09:00:00Z");
const TODAY = "2026-03-10";
const bytes = (n: number) => new ArrayBuffer(n);

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("photoType", () => {
  it.each<[string | null | undefined, string | undefined]>([
    ["image/jpeg", "image/jpeg"],
    ["IMAGE/JPEG; charset=x", "image/jpeg"],
    ["image/png", "image/png"],
    ["image/webp", "image/webp"],
    ["image/heic", "image/heic"],
    ["image/heif", "image/heif"],
    ["image/gif", undefined],
    ["audio/webm", undefined],
    ["", undefined],
    [null, undefined],
    [undefined, undefined],
  ])("%s -> %s", (header, expected) => expect(photoType(header)).toBe(expected));
});

describe("fitSize", () => {
  it.each<[number, number, number, number]>([
    [4032, 3024, 1600, 1200],
    [3024, 4032, 1200, 1600],
    [800, 600, 800, 600],
    [1600, 1600, 1600, 1600],
    [10000, 1, 1600, 1],
  ])("%d x %d -> %d x %d", (w, h, ew, eh) => expect(fitSize(w, h)).toEqual({ width: ew, height: eh }));
  it("takes another limit", () => expect(fitSize(1000, 500, 100)).toEqual({ width: 100, height: 50 }));
});

describe("parsePhoto: how the model may write a receipt", () => {
  const line = { name: "חלב", quantity: 2, unit: "יח׳", price: 12.9 };
  it("reads a clean answer, shekels become agorot on lines", () => {
    expect(parsePhoto({ store: "שופרסל", date: "2026-03-09", total: 123.45, items: [line] }, TODAY)).toEqual({
      store: "שופרסל",
      date: "2026-03-09",
      total: "123.45",
      items: [{ name: "חלב", quantity: 2, unit: "יח׳", price: 1290 }],
    });
  });
  it.each<[unknown, string]>([
    [40, "40"],
    ["40", "40"],
    ["1,234.50", "1234.5"],
    ["₪89.9", "89.9"],
    ["12,5 שקל", "12.5"],
  ])("total %j -> %s", (total, expected) => expect(parsePhoto({ total, items: [] }, TODAY)?.total).toBe(expected));
  it("sums the lines when the total is missing", () => {
    const r = parsePhoto({ items: [{ name: "א", price: 10 }, { name: "ב", price: "5.5" }, { name: "ג", price: null }] }, TODAY);
    expect(r?.total).toBe("15.5");
  });
  it.each<unknown>([null, "text", 5, [], {}, { total: 0 }, { total: "abc" }, { total: -3 }, { items: [{ name: "א", price: null }] }])("no total: %j -> nothing", (raw) =>
    expect(parsePhoto(raw, TODAY)).toBeUndefined(),
  );
  it.each<[unknown, string]>([
    ["2026-03-09", "2026-03-09"],
    ["2026-03-10", "2026-03-10"],
    ["2026-03-11", TODAY],
    ["09/03/2026", TODAY],
    ["2026-02-30", TODAY],
    ["", TODAY],
    [null, TODAY],
  ])("date %j -> %s", (date, expected) => expect(parsePhoto({ total: 5, date }, TODAY)?.date).toBe(expected));
  it("cleans lines: names, quantity, unit, price", () => {
    const r = parsePhoto(
      {
        total: 50,
        items: [
          null,
          "x",
          { name: "   " },
          { name: "  עגבניות   שרי " },
          { name: "קמח", quantity: "1.5", unit: "ק״ג", price: "7,90" },
          { name: "סוכר", quantity: 0, unit: "kg", price: "x" },
          { name: "שמן", quantity: 100000, unit: 5 },
          { name: "אורז", quantity: 0.0004 },
        ],
      },
      TODAY,
    );
    expect(r?.items).toEqual([
      { name: "עגבניות שרי", quantity: 1, unit: "", price: null },
      { name: "קמח", quantity: 1.5, unit: "ק״ג", price: 790 },
      { name: "סוכר", quantity: 1, unit: "", price: null },
      { name: "שמן", quantity: 1, unit: "", price: null },
      { name: "אורז", quantity: 0, unit: "", price: null },
    ]);
  });
  it("keeps at most 100 lines and ignores a non-list", () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ name: `פריט ${i}` }));
    expect(parsePhoto({ total: 5, items: many }, TODAY)?.items).toHaveLength(100);
    expect(parsePhoto({ total: 5, items: "x" }, TODAY)?.items).toEqual([]);
  });
});

describe("understandPhoto", () => {
  const ok = async () => ({ store: "שופרסל", date: "2026-03-09", total: 50, items: [{ name: "חלב" }] });
  it("refuses other types, huge and empty files", async () => {
    expect((await understandPhoto(ok, bytes(5), "audio/webm", NOW)).status).toBe(415);
    expect((await understandPhoto(ok, bytes(MAX_PHOTO_BYTES + 1), "image/jpeg", NOW)).status).toBe(413);
    expect(await understandPhoto(ok, bytes(0), "image/jpeg", NOW)).toEqual({ status: 200, body: { error: PHOTO_ERRORS.empty } });
  });
  it("returns what it read", async () => {
    const r = await understandPhoto(ok, bytes(5), "image/jpeg; x=1", NOW);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ store: "שופרסל", total: "50" });
  });
  it("sends the type and base64 to the model", async () => {
    let seen: unknown[] = [];
    await understandPhoto(async (...a) => ((seen = a), {}), new Uint8Array([104, 105]).buffer, "image/png");
    expect(seen.slice(1)).toEqual(["image/png", "aGk="]);
  });
  it("logs the model error message when the model fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await understandPhoto(async () => {
      throw new Error("boom");
    }, bytes(5), "image/jpeg", NOW);
    await understandPhoto(async () => {
      throw "plain";
    }, bytes(5), "image/jpeg", NOW);
    expect(log).toHaveBeenCalledWith("receipt-photo: model call failed", "boom");
    expect(log).toHaveBeenCalledWith("receipt-photo: model call failed", "plain");
    log.mockRestore();
  });
  it("says so when the model fails or finds no receipt", async () => {
    const boom = async () => {
      throw new Error("x");
    };
    expect(await understandPhoto(boom, bytes(5), "image/jpeg", NOW)).toEqual({ status: 502, body: { error: PHOTO_ERRORS.failed } });
    expect(await understandPhoto(async () => ({ total: 0, items: [] }), bytes(5), "image/jpeg", NOW)).toEqual({ status: 200, body: { error: PHOTO_ERRORS.empty } });
  });
});

async function stock(name: string, extra: Record<string, string> = {}) {
  const added = await addItem(getDb(), { name, place: "מקרר", category: "מוצרי חלב וביצים", amount: "0", want: "2", unit: "יח׳", counted: "yes", ...extra }, NOW);
  if (!added.ok) throw new Error("bad item");
  return added.item;
}

describe("matchPantry", () => {
  it("matches the same name, then the longest pantry name inside the line", async () => {
    await stock("חלב");
    await stock("חלב סויה");
    await stock("שמן");
    const items = await listItems(getDb());
    expect(matchPantry(items, "חלב")?.name).toBe("חלב");
    expect(matchPantry(items, " חלב  ")?.name).toBe("חלב");
    expect(matchPantry(items, "חלב תנובה 3%")?.name).toBe("חלב");
    expect(matchPantry(items, "חלב סויה אלפרו")?.name).toBe("חלב סויה");
    expect(matchPantry(items, "milk")).toBeUndefined();
    expect(matchPantry(items, "חמאה")).toBeUndefined();
    expect(matchPantry(items, "***")).toBeUndefined();
  });
  it("breaks a tie by name", async () => {
    await stock("בצל");
    await stock("עגבניה");
    const items = await listItems(getDb());
    expect(matchPantry(items, "עגבניה בצל")?.name).toBe("בצל");
  });
});

describe("savePhotoReceipt", () => {
  const review = (over: Record<string, unknown> = {}) => ({
    store: "שופרסל דיל",
    date: "2026-03-09",
    total: "123.45",
    items: [
      { name: "חלב תנובה", quantity: 2, unit: "", price: 1290 },
      { name: "חלב", quantity: 1, unit: "", price: 500 },
      { name: "במבה", quantity: 1, unit: "", price: 900 },
    ],
    ...over,
  });

  it("files one expense and restocks matching items (counted and not counted), once each", async () => {
    const db = getDb();
    const milk = await stock("חלב");
    const rice = await stock("אורז", { counted: "no" });
    await db.repo("inventory").update(rice.id, { state: "out" });
    const full = await stock("קמח", { amount: "5", want: "2" });
    const r = await savePhotoReceipt(db, review({ items: [...review().items, { name: "אורז", quantity: 1, unit: "", price: null }, { name: "קמח", quantity: 1, unit: "", price: null }] }), "dafna@example.com", "דפנה", NOW);
    expect(r).toEqual({ ok: true, total: "123.45", restocked: 3, unknown: 1, receiptId: expect.any(String), waiting: false });

    const expenses = await listMonthExpenses(db, "2026-03");
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ amount: 12345, category: "מכולת", note: "שופרסל דיל", date: "2026-03-09", paidBy: "dafna@example.com", source: "receipt" });

    // The record of the receipt: what each line did.
    const receipt = await db.repo<PhotoReceipt>(RECEIPTS).get((r as { receiptId: string }).receiptId);
    expect(receipt).toMatchObject({ store: "שופרסל דיל", date: "2026-03-09", total: 12345, expenseId: expenses[0].id, savedAt: NOW.toISOString(), photo: false });
    expect(receipt!.lines.map((l) => [l.name, l.outcome, l.itemName, l.from, l.to])).toEqual([
      ["חלב תנובה", "restocked", "חלב", "0 יח׳", "2 יח׳"],
      ["חלב", "repeat", "חלב", "0 יח׳", "0 יח׳"],
      ["במבה", "unknown", "", "", ""],
      ["אורז", "restocked", "אורז", "נגמר", "יש"],
      ["קמח", "full", "קמח", "5 יח׳", "5 יח׳"],
    ]);
    expect(receipt!.lines[0]).toMatchObject({ quantity: 2, unit: "", price: 1290, itemId: milk.id });

    const items = await listItems(db);
    expect(items.find((i) => i.id === milk.id)?.amount).toBe(2);
    expect(items.find((i) => i.id === rice.id)?.state).toBe("have");
    expect(items.find((i) => i.id === full.id)?.amount).toBe(5);
    const events = await db.repo<AuditEvent>(AUDIT).list();
    const restocks = events.filter((e) => e.action === "restock");
    expect(restocks).toHaveLength(3);
    expect(new Set(restocks.map((e) => e.source))).toEqual(new Set(["קבלה"]));
    expect(events.find((e) => e.section === "expenses")?.source).toBe("קבלה");
  });

  it("with the bank connected: no expense, the receipt waits for the charge, and joins one that is already here", async () => {
    const db = getDb();
    await stock("במבה");
    await db.repo("bank-transactions").set("t1", {
      date: "2026-03-09", businessName: "שופרסל דיל רמת אביב", amount: 9900, categoryLabel: "", category: "מכולת", installment: "",
      accountNickname: "", status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "",
    });
    const r = await savePhotoReceipt(db, review(), "a@b.c", "א", NOW, true);
    expect(r).toMatchObject({ ok: true, restocked: 1, waiting: true });
    expect(await listMonthExpenses(db, "2026-03")).toHaveLength(0);
    const receipt = await db.repo<PhotoReceipt>(RECEIPTS).get((r as { receiptId: string }).receiptId);
    expect(receipt).toMatchObject({ expenseId: "", txId: "t1" });
  });

  it("uses 'קבלה' as the note when no store was read", async () => {
    const db = getDb();
    await savePhotoReceipt(db, review({ store: "", items: [] }), "a@b.c", "א", NOW);
    expect((await listMonthExpenses(db, "2026-03"))[0].note).toBe("קבלה");
  });

  it("a later bank row for the same purchase is flagged as a likely duplicate", async () => {
    const db = getDb();
    await savePhotoReceipt(db, review(), "a@b.c", "א", NOW);
    const expenses = await listMonthExpenses(db, "2026-03");
    expect(isLikelyDuplicate({ amount: 12345, date: "2026-03-10" }, expenses)).toBe(true);
    expect(isLikelyDuplicate({ amount: 9999, date: "2026-03-10" }, expenses)).toBe(false);
  });

  it.each<[string, unknown]>([
    ["no input", null],
    ["text", "x"],
    ["no total", review({ total: "" })],
    ["bad total", review({ total: "abc" })],
    ["number total", review({ total: 5 })],
    ["zero total", review({ total: "0" })],
    ["bad date", review({ date: "yesterday" })],
    ["future date", review({ date: "2026-03-11" })],
    ["bad items", review({ items: "x" })],
    ["bad line", review({ items: [{ name: "" }] })],
    ["extra line key", review({ items: [{ name: "א", quantity: 1, unit: "", price: null, x: 1 }] })],
  ])("refuses %s and saves nothing", async (_, input) => {
    const db = getDb();
    expect(await savePhotoReceipt(db, input, "a@b.c", "א", NOW)).toEqual({ ok: false, error: PHOTO_ERRORS.save });
    expect(await listMonthExpenses(db, "2026-03")).toHaveLength(0);
  });
});

describe("photoSavedText", () => {
  it.each<[string, number, string]>([
    ["123.45", 3, "נשמר: הוצאה של ₪123.45, 3 פריטים חזרו למלאי"],
    ["1234.00", 1, "נשמר: הוצאה של ₪1,234, פריט אחד חזר למלאי"],
    ["50.00", 0, "נשמר: הוצאה של ₪50"],
  ])("%s / %d", (total, restocked, text) => expect(photoSavedText({ total, restocked })).toBe(text));
  it.each<[number, string]>([
    [3, "נשמר: 3 פריטים חזרו למלאי. ההוצאה תיכנס עם החיוב מהבנק"],
    [1, "נשמר: פריט אחד חזר למלאי. ההוצאה תיכנס עם החיוב מהבנק"],
    [0, "נשמר. ההוצאה תיכנס עם החיוב מהבנק"],
  ])("waiting for the bank, %d back in stock", (restocked, text) => expect(photoSavedText({ total: "50.00", restocked, waiting: true })).toBe(text));
});
