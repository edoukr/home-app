import { CATEGORIES, PLACES, STATE_LABELS, STOCK_STATES, addItem, getItem, isStockState, listItems, needsBuying, setAmount, setState, type Item } from "@/lib/inventory";
import { GROUPS, WHENS, WHEN_LABELS, addTask, loadToday } from "@/lib/meal-tasks";
import { addDish, addMeal, getMeal, loadMealList, loadMealPage, loadSyncedSections } from "@/lib/meals";
import { ToolError, type Tool, type ToolContext } from "@/lib/mcp-server";
import { addToShopping } from "@/lib/shopping";
import { effectiveStore, listStores } from "@/lib/stores";
import { UNITS } from "@/lib/units";
import { loadMyName } from "@/lib/users";

/*
 * The tools Claude sees. Each one wraps the same src/lib function the pages use, so the rules
 * (validation, audit log, meals feeding the shopping list) stay in one place.
 * Not exposed on purpose: bank data, expenses, smart home and deletes (PRODUCT.md, Claude connector).
 */

type Args = Record<string, unknown>;

/** A required or optional string argument, trimmed. */
export function text(args: Args, key: string, required = true): string {
  const v = args[key];
  if (v === undefined || v === null || v === "") {
    if (required) throw new ToolError(`Missing "${key}".`);
    return "";
  }
  if (typeof v !== "string") throw new ToolError(`"${key}" must be a string.`);
  return v.trim();
}

/** A string list argument (a single string counts as one). Empty entries are dropped. */
export function list(args: Args, key: string): string[] {
  const v = args[key];
  const all: unknown[] | undefined = typeof v === "string" ? [v] : Array.isArray(v) ? v : undefined;
  if (!all || !all.every((s) => typeof s === "string")) throw new ToolError(`"${key}" must be a list of strings.`);
  return (all as string[]).map((s) => s.trim()).filter(Boolean);
}

/** An optional number argument; numeric strings are fine. */
export function number(args: Args, key: string): number | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n)) throw new ToolError(`"${key}" must be a number.`);
  return n;
}

/** "2026-12-24" (what a model writes) to "24/12/2026" (what the meal form takes). Anything else passes through. */
export function mealDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

const errorsText = (errors: Record<string, string | undefined>) => Object.values(errors).filter(Boolean).join(" ");

/** How an item reads to Claude. No names of people (PRODUCT.md rule 4). */
export function itemView(item: Item, storeName: string) {
  return {
    id: item.id,
    name: item.name,
    place: item.place,
    category: item.category,
    store: storeName,
    note: item.note,
    counted: item.counted,
    ...(item.counted ? { amount: item.amount, unit: item.unit, buyUpTo: item.want, buyBelow: item.min } : { state: STATE_LABELS[item.state] }),
    onShoppingList: needsBuying(item) && !item.checked,
  };
}

async function viewOf(ctx: ToolContext, item: Item) {
  return itemView(item, effectiveStore(item, await listStores(ctx.db))?.name ?? "");
}

async function needMeal(ctx: ToolContext, id: string): Promise<void> {
  if (!(await getMeal(ctx.db, id))) throw new ToolError("No meal with this id. Use list_meals.");
}

const NO_ARGS = { type: "object" as const, properties: {}, additionalProperties: false };

export const TOOLS: readonly Tool[] = [
  // ---------- Read ----------
  {
    name: "get_shopping_list",
    title: "רשימת קניות",
    description:
      "The shopping list, by store, as the app shows it: pantry items that are low, meal ingredients to buy, project items and one-off lines. `checked` means already in the cart.",
    inputSchema: NO_ARGS,
    readOnly: true,
    run: async (_, ctx) => {
      const sections = await loadSyncedSections(ctx.db, ctx.now);
      return {
        stores: sections.map((s) => ({
          store: s.title,
          groups: s.groups.map((g) => ({ title: g.title, lines: g.lines.map((l) => ({ name: l.name, qty: l.qty, note: l.note, checked: l.checked })) })),
        })),
      };
    },
  },
  {
    name: "list_inventory",
    title: "מלאי",
    description:
      "The pantry (מלאי): every item with where it is kept, its category and store. Counted items have amount/unit, buyUpTo (buy up to this) and buyBelow (goes on the list below this); other items have a state (יש / נגמר בקרוב / נגמר).",
    inputSchema: NO_ARGS,
    readOnly: true,
    run: async (_, ctx) => {
      const [items, stores] = await Promise.all([listItems(ctx.db), listStores(ctx.db)]);
      return { items: items.map((i) => itemView(i, effectiveStore(i, stores)?.name ?? "")) };
    },
  },
  {
    name: "list_meals",
    title: "ארוחות",
    description: "Planned meals: upcoming and past, each with its id, name, when, and what is still missing to buy.",
    inputSchema: NO_ARGS,
    readOnly: true,
    run: async (_, ctx) => {
      const { upcoming, past } = await loadMealList(ctx.db, ctx.now);
      const row = (m: (typeof upcoming)[number]) => ({ id: m.id, name: m.name, when: m.line, status: m.chip });
      return { upcoming: upcoming.map(row), past: past.map(row) };
    },
  },
  {
    name: "get_meal",
    title: "ארוחה",
    description:
      "One meal in full: date, time, guests, dishes with ingredients, each ingredient's status against the pantry (have / buy), and the prep and house tasks.",
    inputSchema: { type: "object", properties: { mealId: { type: "string" } }, required: ["mealId"], additionalProperties: false },
    readOnly: true,
    run: async (args, ctx) => {
      const page = await loadMealPage(ctx.db, text(args, "mealId"), ctx.now);
      if (!page) throw new ToolError("No meal with this id. Use list_meals.");
      const { meal } = page;
      return {
        id: meal.id,
        name: meal.name,
        date: meal.date,
        time: meal.time,
        guests: meal.guests,
        when: page.line,
        dishes: meal.dishes.map((d) => ({ name: d.name, ingredients: d.ingredients })),
        ingredients: page.rows.map((r) => ({ name: r.name, status: r.status, pantry: r.pantry })),
        tasks: (meal.tasks ?? []).map((t) => ({ name: t.name, when: WHEN_LABELS[t.when], group: t.group, done: t.doneAt !== null })),
      };
    },
  },
  {
    name: "get_chores_today",
    title: "מטלות היום",
    description: "Today's chores as the app suggests them (cards, done or not), how many more are due, and whether today is Shabbat or the house is on pause.",
    inputSchema: NO_ARGS,
    readOnly: true,
    run: async (_, ctx) => {
      const { today } = await loadToday(ctx.db, ctx.now.getTime());
      return {
        cards: today.cards.map((c) => ({ name: c.chore.name, done: c.done, ...(c.chore.mealName ? { meal: c.chore.mealName } : {}) })),
        moreDue: today.more,
        allClear: today.allClear,
        shabbat: today.shabbat,
        paused: today.paused,
      };
    },
  },
  {
    name: "list_stores",
    title: "חנויות",
    description: "The stores the house buys from, with ids (for add_inventory_item).",
    inputSchema: NO_ARGS,
    readOnly: true,
    run: async (_, ctx) => ({ stores: (await listStores(ctx.db)).map((s) => ({ id: s.id, name: s.name, kind: s.kind })) }),
  },

  // ---------- Write ----------
  {
    name: "add_to_shopping_list",
    title: "הוספה לרשימת קניות",
    description:
      "Put things on the shopping list. A name that matches a pantry item puts that item on the list at its store; any other name becomes a one-off line. Already on the list is fine (nothing doubles). Use Hebrew names as the house writes them.",
    inputSchema: {
      type: "object",
      properties: { names: { type: "array", items: { type: "string" }, minItems: 1 } },
      required: ["names"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const names = list(args, "names");
      if (names.length === 0) throw new ToolError('"names" is empty.');
      const by = await loadMyName(ctx.db, ctx.email, undefined);
      const results = [];
      for (const name of names) {
        const r = await addToShopping(ctx.db, name, by, ctx.now, ctx.email);
        results.push(r.ok ? { name: r.name, result: r.already ? "already on the list" : "added", store: r.store } : { name, result: "error", error: r.error });
      }
      return { results };
    },
  },
  {
    name: "update_inventory_item",
    title: "עדכון מלאי",
    description:
      "Set what the house has of one pantry item: `amount` for a counted item, or `state` (have / soon / out) for an item that is not counted. Get ids from list_inventory.",
    inputSchema: {
      type: "object",
      properties: { itemId: { type: "string" }, amount: { type: "number", minimum: 0 }, state: { type: "string", enum: [...STOCK_STATES] } },
      required: ["itemId"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const id = text(args, "itemId");
      const item = await getItem(ctx.db, id);
      if (!item) throw new ToolError("No pantry item with this id. Use list_inventory.");
      if (item.counted) {
        const amount = number(args, "amount");
        if (amount === undefined || amount < 0) throw new ToolError("This item is counted: send `amount` (0 or more).");
        await setAmount(ctx.db, id, amount, ctx.now, ctx.email);
      } else {
        const state = text(args, "state", false);
        if (!isStockState(state)) throw new ToolError("This item is not counted: send `state` (have, soon or out).");
        await setState(ctx.db, id, state, ctx.email, ctx.now);
      }
      return viewOf(ctx, (await getItem(ctx.db, id))!);
    },
  },
  {
    name: "add_inventory_item",
    title: "פריט חדש במלאי",
    description:
      "Add a new item to the pantry. Check list_inventory first so it is not a duplicate. `buyUpTo` is how many to have after shopping; `buyBelow` puts it on the list below that amount (empty: same as buyUpTo). No amount means none in the house now.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        place: { type: "string", enum: [...PLACES] },
        category: { type: "string", enum: [...CATEGORIES] },
        unit: { type: "string", enum: [...UNITS] },
        amount: { type: "number", minimum: 0 },
        buyUpTo: { type: "number", minimum: 0 },
        buyBelow: { type: "number", minimum: 0 },
        storeId: { type: "string" },
        note: { type: "string" },
      },
      required: ["name", "place", "category"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const n = (key: string) => {
        const v = number(args, key);
        return v === undefined ? "" : String(v);
      };
      const input = {
        name: text(args, "name"),
        place: text(args, "place"),
        category: text(args, "category"),
        unit: text(args, "unit", false),
        amount: n("amount") || "0",
        want: n("buyUpTo"),
        min: n("buyBelow"),
        storeId: text(args, "storeId", false),
        note: text(args, "note", false),
      };
      const by = await loadMyName(ctx.db, ctx.email, undefined);
      const r = await addItem(ctx.db, input, ctx.now, by, ctx.email);
      if (!r.ok) throw new ToolError(errorsText(r.errors));
      return { added: await viewOf(ctx, r.item) };
    },
  },
  {
    name: "create_meal",
    title: "ארוחה חדשה",
    description: "Plan a new meal (a dinner, a holiday meal, guests). Add dishes with add_dish after.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
        time: { type: "string", description: "HH:MM, 24h" },
        guests: { type: "integer", minimum: 1 },
      },
      required: ["name", "date", "time", "guests"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const guests = number(args, "guests");
      const input = { name: text(args, "name"), date: mealDate(text(args, "date")), time: text(args, "time"), guests: guests === undefined ? "" : String(guests) };
      const r = await addMeal(ctx.db, input, ctx.now);
      if (!r.ok) throw new ToolError(errorsText(r.errors));
      return { id: r.meal.id, name: r.meal.name, date: r.meal.date, time: r.meal.time, guests: r.meal.guests };
    },
  },
  {
    name: "add_dish",
    title: "מנה לארוחה",
    description:
      'Add a dish to a meal with its ingredients, one per entry, with an amount when it matters ("2 ק״ג תפוחי אדמה", "שמן זית"; no commas inside an entry). The ingredients do not go on the shopping list by themselves: they show on the meal page as ticked suggestions, and a person sends them with "הוספה לרשימה".',
    inputSchema: {
      type: "object",
      properties: { mealId: { type: "string" }, name: { type: "string" }, ingredients: { type: "array", items: { type: "string" } } },
      required: ["mealId", "name", "ingredients"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const mealId = text(args, "mealId");
      const name = text(args, "name");
      const ingredients = list(args, "ingredients");
      await needMeal(ctx, mealId);
      const r = await addDish(ctx.db, mealId, name, ingredients.join("\n"));
      if (!r.ok) throw new ToolError(r.error);
      return { added: name, ingredients };
    },
  },
  {
    name: "add_meal_task",
    title: "משימה לארוחה",
    description:
      "Add a task to a meal: `group` prep (cooking ahead) or house (cleaning, setting the table). `when` is relative to the meal: twoDays, dayBefore, morning, hourBefore. It shows on the chores page on that day.",
    inputSchema: {
      type: "object",
      properties: { mealId: { type: "string" }, name: { type: "string" }, when: { type: "string", enum: [...WHENS] }, group: { type: "string", enum: [...GROUPS] } },
      required: ["mealId", "name", "when", "group"],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (args, ctx) => {
      const mealId = text(args, "mealId");
      const name = text(args, "name");
      await needMeal(ctx, mealId);
      const r = await addTask(ctx.db, mealId, name, text(args, "when"), text(args, "group"));
      if (!r.ok) throw new ToolError(r.error);
      return { added: name };
    },
  },
];
