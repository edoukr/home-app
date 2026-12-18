import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { addItem, getItem } from "@/lib/inventory";
import { ToolError, type ToolContext } from "@/lib/mcp-server";
import { addStore } from "@/lib/stores";
import { TOOLS, itemView, list, mealDate, number, text } from "./mcp-tools";

// Wednesday 2026-12-16, 12:00 in Jerusalem: chores run as on any weekday.
const NOW = new Date("2026-12-16T10:00:00Z");
const EMAIL = "edo@example.com";

let ctx: ToolContext;
beforeEach(() => {
  ctx = { db: createMemoryDb(), email: EMAIL, now: NOW };
});

const call = (name: string, args: Record<string, unknown> = {}) => {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.run(args, ctx) as Promise<Record<string, unknown>>;
};
const fails = (name: string, args: Record<string, unknown>, message: string | RegExp) => expect(call(name, args)).rejects.toThrow(message);

async function item(name: string, unit = "יח׳", amount = "2", storeId = "", category = "אחר") {
  const r = await addItem(ctx.db, { name, place: "מזווה", category, unit, amount, want: "3", storeId }, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.item;
}

async function meal(name = "ארוחת שישי", date = "2026-12-16") {
  return (await call("create_meal", { name, date, time: "20:00", guests: 4 })) as { id: string };
}

describe("argument helpers", () => {
  it("text", () => {
    expect(text({ a: "  x " }, "a")).toBe("x");
    expect(text({}, "a", false)).toBe("");
    expect(text({ a: null }, "a", false)).toBe("");
    expect(() => text({ a: "" }, "a")).toThrow(ToolError);
    expect(() => text({ a: 3 }, "a")).toThrow('"a" must be a string.');
  });

  it("list", () => {
    expect(list({ a: " x " }, "a")).toEqual(["x"]);
    expect(list({ a: ["x", " ", "y"] }, "a")).toEqual(["x", "y"]);
    expect(() => list({ a: 3 }, "a")).toThrow(ToolError);
    expect(() => list({ a: ["x", 3] }, "a")).toThrow(ToolError);
  });

  it("number", () => {
    expect(number({ a: 2.5 }, "a")).toBe(2.5);
    expect(number({ a: " 3 " }, "a")).toBe(3);
    expect(number({}, "a")).toBeUndefined();
    expect(number({ a: null }, "a")).toBeUndefined();
    expect(number({ a: "" }, "a")).toBeUndefined();
    expect(() => number({ a: "x" }, "a")).toThrow(ToolError);
    expect(() => number({ a: true }, "a")).toThrow(ToolError);
  });

  it("mealDate", () => {
    expect(mealDate("2026-12-24")).toBe("24/12/2026");
    expect(mealDate("24/12/2026")).toBe("24/12/2026");
  });

  it("every tool has a schema and a title", () => {
    for (const t of TOOLS) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.title).not.toBe("");
    }
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
  });
});

describe("inventory", () => {
  it("lists counted and uncounted items with their store", async () => {
    const store = await addStore(ctx.db, { name: "שופרסל", kind: "חנות" });
    if (!store.ok) throw new Error("store");
    await item("חלב", "יח׳", "0", store.store.id);
    await item("כמון", "גרם", "2", "", "תבלינים");
    const { items } = (await call("list_inventory")) as { items: Record<string, unknown>[] };
    expect(items.find((i) => i.name === "חלב")).toMatchObject({ counted: true, amount: 0, unit: "יח׳", buyUpTo: 3, store: "שופרסל", onShoppingList: true });
    expect(items.find((i) => i.name === "כמון")).toMatchObject({ counted: false, state: "יש", store: "", onShoppingList: false });
    const stores = await call("list_stores");
    expect(stores).toEqual({ stores: [{ id: store.store.id, name: "שופרסל", kind: "חנות" }] });
  });

  it("an item ticked in the cart is not shown as on the list", async () => {
    const i = await item("ביצים", "יח׳", "0");
    expect(itemView({ ...i, checked: true }, "").onShoppingList).toBe(false);
  });

  it("sets the amount of a counted item and the state of another", async () => {
    const milk = await item("חלב");
    const cumin = await item("כמון", "גרם", "2", "", "תבלינים");
    expect(await call("update_inventory_item", { itemId: milk.id, amount: "5" })).toMatchObject({ amount: 5 });
    expect(await call("update_inventory_item", { itemId: cumin.id, state: "out" })).toMatchObject({ state: "נגמר" });
    expect((await getItem(ctx.db, milk.id))?.amount).toBe(5);
  });

  it("explains a wrong update", async () => {
    const milk = await item("חלב");
    const cumin = await item("כמון", "גרם", "2", "", "תבלינים");
    await fails("update_inventory_item", { itemId: "nope", amount: 1 }, "No pantry item");
    await fails("update_inventory_item", { itemId: milk.id }, "send `amount`");
    await fails("update_inventory_item", { itemId: milk.id, amount: -1 }, "send `amount`");
    await fails("update_inventory_item", { itemId: cumin.id }, "send `state`");
    await fails("update_inventory_item", { itemId: cumin.id, state: "gone" }, "send `state`");
  });

  it("adds an item, with or without amounts", async () => {
    const r = await call("add_inventory_item", { name: "טחינה", place: "מקרר", category: "אחר", amount: 1, buyUpTo: 2, buyBelow: 1, note: "גולדן" });
    expect(r.added).toMatchObject({ name: "טחינה", place: "מקרר", amount: 1, buyUpTo: 2, buyBelow: 1, note: "גולדן" });
    const plain = await call("add_inventory_item", { name: "מלח", place: "מזווה", category: "אחר" });
    expect(plain.added).toMatchObject({ name: "מלח", counted: true, amount: 0, onShoppingList: true });
  });

  it("explains a bad new item", async () => {
    await fails("add_inventory_item", { name: "טחינה", place: "גג", category: "אחר" }, /\S/);
    await fails("add_inventory_item", { place: "מקרר", category: "אחר" }, 'Missing "name"');
  });
});

describe("shopping list", () => {
  it("adds pantry items and one-offs, once", async () => {
    await item("חלב", "יח׳", "3");
    const r = (await call("add_to_shopping_list", { names: ["חלב", "נרות שבת", "  "] })) as { results: Record<string, unknown>[] };
    expect(r.results).toEqual([
      { name: "חלב", result: "added", store: expect.any(String) },
      { name: "נרות שבת", result: "added", store: expect.any(String) },
    ]);
    const again = (await call("add_to_shopping_list", { names: "חלב" })) as { results: Record<string, unknown>[] };
    expect(again.results[0]).toMatchObject({ result: "already on the list" });
    const listed = JSON.stringify(await call("get_shopping_list"));
    expect(listed).toContain("חלב");
    expect(listed).toContain("נרות שבת");
  });

  it("explains bad names", async () => {
    await fails("add_to_shopping_list", { names: [" "] }, "empty");
    const r = (await call("add_to_shopping_list", { names: ["א".repeat(200)] })) as { results: Record<string, unknown>[] };
    expect(r.results[0]).toMatchObject({ result: "error" });
  });
});

describe("meals", () => {
  it("plans a meal with a dish and a task, and its ingredients wait for a person to send them to the list", async () => {
    const m = await meal();
    expect(m).toMatchObject({ name: "ארוחת שישי", date: "2026-12-16", time: "20:00", guests: 4 });
    expect(await call("add_dish", { mealId: m.id, name: "שקשוקה", ingredients: ["6 ביצים", "רסק עגבניות"] })).toEqual({ added: "שקשוקה", ingredients: ["6 ביצים", "רסק עגבניות"] });
    expect(await call("add_meal_task", { mealId: m.id, name: "לקנות פרחים", when: "morning", group: "house" })).toEqual({ added: "לקנות פרחים" });

    const full = await call("get_meal", { mealId: m.id });
    expect(full).toMatchObject({ name: "ארוחת שישי", dishes: [{ name: "שקשוקה" }], tasks: [{ name: "לקנות פרחים", when: "בבוקר", group: "house", done: false }] });
    expect((full.ingredients as { status: string }[]).every((r) => r.status === "buy")).toBe(true);
    expect(JSON.stringify(await call("get_shopping_list"))).not.toContain("לארוחת שישי");

    const meals = (await call("list_meals")) as { upcoming: { id: string }[]; past: unknown[] };
    expect(meals.upcoming.map((x) => x.id)).toContain(m.id);

    const chores = (await call("get_chores_today")) as { cards: Record<string, unknown>[]; shabbat: boolean };
    expect(chores.cards).toContainEqual({ name: "לקנות פרחים", done: false, meal: "ארוחת שישי" });
    expect(chores.cards.some((c) => !("meal" in c))).toBe(true);
    expect(chores.shabbat).toBe(false);
  });

  it("a meal with no tasks shows none", async () => {
    const m = await meal("ארוחה ריקה", "2026-12-20");
    expect(await call("get_meal", { mealId: m.id })).toMatchObject({ dishes: [], tasks: [] });
  });

  it("explains wrong meal calls", async () => {
    const m = await meal();
    await fails("create_meal", { name: "x", date: "next week", time: "20:00", guests: 4 }, /\S/);
    await fails("create_meal", { name: "x", date: "2026-12-20", time: "20:00" }, /\S/);
    await fails("get_meal", { mealId: "nope" }, "No meal");
    await fails("add_dish", { mealId: "nope", name: "x", ingredients: [] }, "No meal");
    await fails("add_dish", { mealId: m.id, name: " ", ingredients: [] }, /\S/);
    await fails("add_meal_task", { mealId: "nope", name: "x", when: "morning", group: "prep" }, "No meal");
    await fails("add_meal_task", { mealId: m.id, name: "x", when: "later", group: "prep" }, /\S/);
  });
});
