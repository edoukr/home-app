import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, getItem, updateItem, setAmount } from "@/lib/inventory";
import { ITEM_FIELDS, itemFormValues, mergeItemEdit } from "@/lib/inventory-merge";
import type { Store } from "@/lib/stores";

const milk = { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3", unit: "יח׳", min: "2", want: "4", counted: "yes", storeId: "", price: "", note: "" };
beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
});

const store ={ id: "s1", name: "שופרסל" } as Store;

describe("itemFormValues", () => {
  it("writes every field as form text", async () => {
    resetDb();
    const db = getDb();
    const added = await addItem(db, { ...milk, price: "7.2", note: "תנובה" });
    if (!added.ok) throw new Error("add");
    const v = itemFormValues({ ...added.item, storeId: "s1" }, [store]);
    expect(Object.keys(v).sort()).toEqual([...ITEM_FIELDS].sort());
    expect(v).toMatchObject({ name: "חלב", amount: "3", counted: "yes", storeId: "s1", price: "7.2", note: "תנובה" });
    expect(itemFormValues({ ...added.item, counted: false }, []).counted).toBe("no");
  });
});

describe("mergeItemEdit", () => {
  const base = { ...milk };
  const current = { ...milk, amount: "0", note: "תנובה 3%" };

  it.each([
    ["only the price changed: their count and note stay", { ...milk, price: "7.2" }, { ...current, price: "7.2" }],
    ["the same field changed on both: the form wins", { ...milk, amount: "5" }, { ...current, amount: "5" }],
    ["nothing changed: their version", { ...milk }, current],
  ])("%s", (_n, submitted, want) => {
    expect(mergeItemEdit(base, submitted, current)).toEqual(want);
  });

  it("without a snapshot the form wins in full", () => {
    expect(mergeItemEdit(undefined, milk, current)).toEqual(milk);
    expect(mergeItemEdit({}, milk, current)).toEqual(milk);
  });
});

describe("stale form, end to end", () => {
  it("keeps the other person's count (milk stays on the list) and note", async () => {
    resetDb();
    const db = getDb();
    const added = await addItem(db, milk);
    if (!added.ok) throw new Error("add");
    const id = added.item.id;
    const opened = itemFormValues(added.item, []);
    await updateItem(db, id, { ...milk, note: "תנובה 3%" });
    await setAmount(db, id, 0);
    const now = (await getItem(db, id))!;
    const merged = mergeItemEdit(opened, { ...opened, price: "7.2" }, itemFormValues(now, []));
    expect(await updateItem(db, id, merged)).toEqual({ ok: true });
    expect(await getItem(db, id)).toMatchObject({ amount: 0, note: "תנובה 3%", price: 720 });
  });
});
