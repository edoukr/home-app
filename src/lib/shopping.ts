import { itemEntity, log } from "@/lib/audit-inventory";
import type { Db } from "@/lib/db";
import { compareNames } from "@/lib/name-order";
import type { Meal } from "@/lib/meals";
import { addExpense, deleteExpense, ERRORS as EXPENSE_ERRORS, getExpense, isTooBigAmount, parseAmountToAgorot, type Expense } from "@/lib/expenses";
import { addItem, addToList, CATEGORIES, COLLECTION as INVENTORY, DEFAULT_CATEGORY, listItems, MAX_NAME_LENGTH, needsBuying, STATE_LABELS, toBuy, type Item, type StockState } from "@/lib/inventory";
import { suggestPlace } from "@/lib/inventory-add";
import { guessCategory } from "@/lib/inventory-category";
import { DONE_STATUS, ITEMS as PROJECT_ITEMS, listOpenBuyItems, listProjects, type ProjectItem } from "@/lib/projects";
import { categoryStore, effectiveStore, listStores, projectItemStore, sortStores, type Store } from "@/lib/stores";
import { buyLabel, convertQty, sumQty } from "@/lib/meal-amounts";
import { DEFAULT_UNIT, formatAmount, formatQuantity, stepFor, type Unit } from "@/lib/units";

export const NO_STORE_TITLE = "בלי חנות";
export const GROCERIES = "מכולת";
export const HOME = "בית";

/** One-off lines (light bulbs, a gift): not pantry items, gone when bought. */
export const ONE_OFFS = "shopping-oneoffs";
export const ONE_OFF_GROUP = "עוד דברים";

/** Names bought lately, for the "recently bought" chips. One record per name. */
export const BOUGHT = "shopping-bought";
export type Bought = { id: string; name: string; boughtAt: string };
export const RECENT_DAYS = 28;
export const MAX_RECENT = 12;

export type OneOff = {
  id: string;
  name: string;
  checked: boolean;
  addedBy: string;
  createdAt: string;
  /** Set when a meal put it here (see meals.ts): the meal, the ingredient key, and the group title "ארוחה: <name>". */
  mealId?: string;
  mealKey?: string;
  group?: string;
  /** How much of it the meal needs to buy (null or missing: no amount typed). */
  amount?: number | null;
  unit?: Unit | null;
};

export type Line = {
  /** "i:<id>" for an inventory item, "p:<id>" for a project item, "o:<id>" for a one-off. */
  key: string;
  name: string;
  /** "×2", "2 ק״ג" or "". */
  qty: string;
  note: string;
  /** First name, "" when unknown. */
  addedBy: string;
  checked: boolean;
};
export type Group = { title: string; project: boolean; lines: Line[] };
/** One store (storeId "" is "בלי חנות"). Finishing shopping works on one section. */
export type Section = { storeId: string; title: string; groups: Group[] };

/** How many to buy: "×2", "2 ק״ג". Empty for a single counted item ("×1" is not shown) and for items we do not count. */
export function qtyText(item: Item): string {
  if (!item.counted) return "";
  const n = Math.max(stepFor(item.unit), toBuy(item));
  if (item.unit !== DEFAULT_UNIT) return formatAmount(n, item.unit);
  return n === 1 ? "" : `×${formatQuantity(n)}`;
}

/** The small line under the name: "3% · הוסיף: דנה". */
export function lineSub(line: Pick<Line, "note" | "addedBy">): string {
  return [line.note, line.addedBy && `הוסיף: ${line.addedBy}`].filter(Boolean).join(" · ");
}

/** "חלב ×2", "קמח 2 ק״ג". */
export function lineLabel(line: Pick<Line, "name" | "qty">): string {
  return line.qty ? `${line.name} ${line.qty}` : line.name;
}

const byName = (a: Line, b: Line) => compareNames(a.name, b.name) || a.key.localeCompare(b.key);
/** Open lines first, ticked ones at the bottom. */
const sortLines = (lines: Line[]) => [...lines].sort((a, b) => Number(a.checked) - Number(b.checked) || byName(a, b));

export type ShoppingProject = ProjectItem & { projectName: string };

const MEAL_PREFIX = "ארוחה: ";

/** The small line of a meal ingredient: "לארוחת שישי", or "לארוחת שישי, ארוחת שבת" when two meals need it. */
export function forMealText(names: readonly string[]): string {
  return [...new Set(names)].map((n) => (n.startsWith("ארוחת") ? `ל${n}` : `לארוחה: ${n}`)).join(", ");
}

/** Pantry item id -> names of the upcoming meals that need it (built in meals.ts). */
export type PantryMeals = ReadonlyMap<string, readonly string[]>;

/** Pantry item id -> how much the upcoming meals still need to buy of it (built in meals.ts). */
export type PantryNeeds = ReadonlyMap<string, { qty: number; unit: Unit }>;

/** The amount of a pantry line: the larger of the pantry's buy amount and what the meals need (#1447). */
export function pantryLineQty(item: Item, need: { qty: number; unit: Unit } | undefined): string {
  const own = qtyText(item);
  if (!need) return own;
  if (!item.counted) return buyLabel(need.qty, need.unit);
  const have = convertQty(Math.max(stepFor(item.unit), toBuy(item)), item.unit, need.unit);
  // Units that do not match: keep the pantry's own amount.
  return have !== null && need.qty > have ? buyLabel(need.qty, need.unit) : own;
}

/** A one-off as a list line. Meal lines say which meal they are for. */
function oneOffLine(o: OneOff): Line {
  const meal = o.group?.startsWith(MEAL_PREFIX) ? forMealText([o.group.slice(MEAL_PREFIX.length)]) : "";
  return { key: `o:${o.id}`, name: o.name, qty: o.amount ? buyLabel(o.amount, o.unit as Unit) : "", note: meal, addedBy: o.addedBy, checked: o.checked };
}

/** The one-off ids behind a line key ("o:a" or, for a combined meal line, "o:a,b"). */
export function oneOffIds(key: string): string[] {
  return key.slice(2).split(",");
}

/** "2 ארוחות". */
export function mealsText(n: number): string {
  return `${n} ארוחות`;
}

/** The same ingredient from several meals becomes one line ("ביצים · 2 ארוחות"). It is ticked when all are. */
export function combineMealLines(oneOffs: readonly OneOff[]): Line[] {
  const groups = new Map<string, OneOff[]>();
  for (const o of oneOffs) {
    const k = o.name.trim().replace(/\s+/g, " ").toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  return [...groups.values()].map((same) => {
    const first = oneOffLine(same[0]);
    if (same.length === 1) return first;
    const meals = new Set(same.map((o) => o.mealId)).size;
    const total = sumQty(same.flatMap((o) => (o.amount ? [{ qty: o.amount, unit: o.unit as Unit }] : [])));
    return {
      ...first,
      key: `o:${same.map((o) => o.id).join(",")}`,
      qty: total ? buyLabel(total.qty, total.unit) : "",
      note: mealsText(meals),
      checked: same.every((o) => o.checked),
    };
  });
}

/**
 * The list: by store (by name, "בלי חנות" last), then inventory categories in supermarket order,
 * then one group per project. Project items go to their store, else the project default.
 */
export function buildSections(
  items: readonly Item[],
  projectItems: readonly ShoppingProject[],
  stores: readonly Store[],
  oneOffs: readonly OneOff[] = [],
  pantryMeals: PantryMeals = new Map(),
  pantryNeeds: PantryNeeds = new Map(),
): Section[] {
  const storeIds = [...sortStores(stores).map((s) => s.id), ""];
  const title = (id: string) => stores.find((s) => s.id === id)?.name ?? NO_STORE_TITLE;
  const wanted = items.filter(needsBuying);
  // A meal line goes where its pantry item goes, else to the default store of its guessed category.
  const nameKey = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();
  const pantryByName = new Map(items.map((i) => [nameKey(i.name), i]));
  const mealStoreId = (o: OneOff): string => {
    const pantry = pantryByName.get(nameKey(o.name));
    if (pantry) return effectiveStore(pantry, stores)?.id ?? "";
    const category = guessCategory(o.name);
    return (category && categoryStore(category, stores)?.id) || "";
  };
  return storeIds
    .map((storeId) => {
      const mine = wanted.filter((i) => (effectiveStore(i, stores)?.id ?? "") === storeId);
      // A meal's ingredient sits in the aisle group of its name; unknown ones go to "עוד דברים".
      const mealLines = (category: string | undefined): Line[] =>
        combineMealLines(oneOffs.filter((o) => o.mealId && mealStoreId(o) === storeId && guessCategory(o.name) === category));
      const categories: Group[] = CATEGORIES.map((category) => ({
        title: category,
        project: false,
        lines: sortLines([
          ...mine
            .filter((i) => i.category === category)
            .map((i) => ({
              key: `i:${i.id}`,
              name: i.name,
              qty: pantryLineQty(i, pantryNeeds.get(i.id)),
              note: [i.note, forMealText(pantryMeals.get(i.id) ?? [])].filter(Boolean).join(" · "),
              addedBy: i.addedBy,
              checked: i.checked,
            })),
          ...mealLines(category),
        ]),
      }));
      const theirs = projectItems.filter((p) => !p.done && (projectItemStore(p, stores)?.id ?? "") === storeId);
      const names = [...new Set(theirs.map((p) => p.projectName))].sort((a, b) => a.localeCompare(b, "he"));
      const projects: Group[] = names.map((name) => ({
        title: `פרויקט: ${name}`,
        project: true,
        lines: sortLines(
          theirs
            .filter((p) => p.projectName === name)
            .map((p) => ({ key: `p:${p.id}`, name: p.text, qty: "", note: "", addedBy: "", checked: p.checked })),
        ),
      }));
      // One-offs have no store: they sit under "בלי חנות".
      const extras: Group[] =
        storeId === ""
          ? [
              {
                title: ONE_OFF_GROUP,
                project: false,
                lines: sortLines([...oneOffs.filter((o) => !o.mealId).map(oneOffLine), ...mealLines(undefined)]),
              },
            ]
          : [];
      const groups = [...categories, ...extras, ...projects].filter((g) => g.lines.length > 0);
      return { storeId, title: title(storeId), groups };
    })
    .filter((s) => s.groups.length > 0);
}

/** Flip one line and move it (up or down) inside its group. Pure, so the page can show it before the server answers. */
export function toggleLine(sections: readonly Section[], key: string): Section[] {
  return sections.map((s) => ({
    ...s,
    groups: s.groups.map((g) => ({ ...g, lines: sortLines(g.lines.map((l) => (l.key === key ? { ...l, checked: !l.checked } : l))) })),
  }));
}

/** All lines of a section. */
export function sectionLines(section: Section): Line[] {
  return section.groups.flatMap((g) => g.lines);
}

/** Ticked lines in the section. */
export function checkedCount(section: Section): number {
  return sectionLines(section).filter((l) => l.checked).length;
}

/** "פריט אחד", "3 פריטים". */
export function countText(n: number): string {
  return n === 1 ? "פריט אחד" : `${n} פריטים`;
}

/** The sheet title: "3 פריטים חוזרים למלאי". */
export function backToStockText(n: number): string {
  return n === 1 ? "פריט אחד חוזר למלאי" : `${n} פריטים חוזרים למלאי`;
}

/**
 * The toast after finishing. `shown`: names on the sheet when it was saved; `saved`: names the server
 * really saved. Same set: "הקנייה נשמרה". Otherwise it says what stayed on the list or was added.
 */
export function finishToastText(shown: readonly string[], saved: readonly string[]): string {
  const left = shown.filter((n) => !saved.includes(n));
  const extra = saved.filter((n) => !shown.includes(n));
  if (left.length === 0 && extra.length === 0) return "הקנייה נשמרה";
  const parts: string[] = [];
  if (left.length > 0) parts.push(`${left.join(", ")} נשאר ברשימה`);
  if (extra.length > 0) parts.push(`${extra.join(", ")} נוסף לקנייה`);
  return `הקנייה נשמרה: ${saved.join(", ")} · ${parts.join(" · ")}`;
}

/**
 * What "סיימנו קניות" will do, one line each: pantry items go back to stock, project items are
 * bought for their project, one-offs are just bought.
 */
export function finishSummary(section: Section): string[] {
  const out: string[] = [];
  const ticked = section.groups.map((g) => ({ g, lines: g.lines.filter((l) => l.checked) }));
  const pantry = ticked.flatMap((t) => t.lines).filter((l) => l.key.startsWith("i:")).length;
  if (pantry > 0) out.push(backToStockText(pantry));
  for (const { g, lines } of ticked) {
    const project = lines.filter((l) => l.key.startsWith("p:")).length;
    if (project > 0) out.push(`${countText(project)} לפרויקט ${g.title.replace(/^פרויקט: /, "")}`);
  }
  const oneOffs = ticked.flatMap((t) => t.lines).filter((l) => l.key.startsWith("o:")).length;
  if (oneOffs > 0) out.push(oneOffs === 1 ? "פריט אחד נקנה" : `${oneOffs} פריטים נקנים`);
  return out;
}

/** Store headings only matter once a store is set up: with none, the list is one plain list. */
export function showStoreHeadings(sections: readonly Section[]): boolean {
  return sections.some((s) => s.storeId !== "");
}

/** How many lines are on the list. */
export function lineCount(sections: readonly Section[]): number {
  return allLines(sections).length;
}

/** Text to copy: what is left to buy, per store and group. Empty when all is ticked. */
export function shoppingText(sections: readonly Section[]): string {
  const headings = showStoreHeadings(sections);
  const parts = sections.flatMap((s) => {
    const groups = s.groups
      .map((g) => ({ ...g, lines: g.lines.filter((l) => !l.checked) }))
      .filter((g) => g.lines.length > 0);
    if (groups.length === 0) return [];
    return ["", ...(headings ? [s.title] : []), ...groups.flatMap((g) => [g.title, ...g.lines.map((l) => `- ${lineLabel(l)}${l.note ? ` (${l.note})` : ""}`)])];
  });
  return parts.length === 0 ? "" : ["רשימת קניות", ...parts].join("\n");
}

/** Everything the page needs. */
export async function loadSections(db: Db, pantryMeals: PantryMeals = new Map(), known?: Item[], pantryNeeds: PantryNeeds = new Map()): Promise<Section[]> {
  const [items, projectItems, projects, stores, oneOffs] = await Promise.all([
    known ?? listItems(db),
    listOpenBuyItems(db),
    listProjects(db),
    listStores(db),
    db.repo<OneOff>(ONE_OFFS).list(),
  ]);
  // A finished project's open items are not on the list either.
  const names = new Map(projects.filter((p) => p.status !== DONE_STATUS).map((p) => [p.id, p.name]));
  // Items of a deleted project are not on the list.
  const shown = projectItems.filter((p) => names.has(p.projectId)).map((p) => ({ ...p, projectName: names.get(p.projectId)! }));
  return buildSections(items, shown, stores, oneOffs, pantryMeals, pantryNeeds);
}

/** Tick or untick a line (shared by both phones). False when the line is gone (the other phone deleted or finished it). */
export async function setLineChecked(db: Db, key: string, checked: boolean, actor = "", now: Date = new Date()): Promise<boolean> {
  const [kind, id] = [key.slice(0, 2), key.slice(2)];
  let was = null as boolean | null;
  const set = (doc: { checked: boolean }) => {
    was = doc.checked;
    return { checked };
  };
  let name: string | undefined;
  if (kind === "i:") name = (await db.repo<Item>(INVENTORY).mutate(id, set))?.name;
  else if (kind === "p:") name = (await db.repo<ProjectItem>(PROJECT_ITEMS).mutate(id, set))?.text;
  else if (kind === "o:") {
    for (const one of oneOffIds(key)) name = (await db.repo<OneOff>(ONE_OFFS).mutate(one, set))?.name ?? name;
  }
  if (name !== undefined && was !== checked) await log(db, actor, checked ? "tick" : "untick", { section: "inventory", id, name }, [], now);
  return name !== undefined;
}

/** The note when a tick found its line gone: a pantry item was deleted, anything else left the list. */
export function goneLineText(line: Pick<Line, "key" | "name">): string {
  return line.key.startsWith("i:") ? `${line.name} נמחק מהמלאי בינתיים` : `${line.name} כבר לא ברשימה`;
}

/** `already`: it was on the list and not ticked, so nothing changed. `store`: where it will be bought ("" when the house has no stores: nothing to say). */
export type AddResult = { ok: true; kind: "pantry" | "oneoff"; name: string; already: boolean; store: string } | { ok: false; error: string };

/** What to tell the user after an add: "נוסף: חלב · שופרסל" or "חלב כבר ברשימה". */
export function addStatusText(result: Extract<AddResult, { ok: true }>): string {
  if (result.already) return `${result.name} כבר ברשימה`;
  return result.store ? `נוסף: ${result.name} · ${result.store}` : `נוסף: ${result.name}`;
}

const squash = (s: string) => s.trim().replace(/\s+/g, " ");
const sameName = (a: string, b: string) => squash(a).toLowerCase() === squash(b).toLowerCase();

/** The pantry item with this name (ignores case and extra spaces), if any. */
export function findPantryItem(items: readonly Item[], name: string): Item | undefined {
  return items.find((i) => sameName(i.name, name));
}

/**
 * The add box on the list. A name that is in the pantry puts that item on the list;
 * anything else becomes a one-off line (no store, no amount). Typing the same one-off twice adds it once.
 */
export async function addToShopping(db: Db, name: string, addedBy: string, now: Date = new Date(), actor = ""): Promise<AddResult> {
  const clean = squash(name);
  if (!clean || clean.length > MAX_NAME_LENGTH) return { ok: false, error: ERRORS.name };
  const match = findPantryItem(await listItems(db), clean);
  if (match) {
    const stores = await listStores(db);
    const store = stores.length === 0 ? "" : (effectiveStore(match, stores)?.name ?? NO_STORE_TITLE);
    if (needsBuying(match) && !match.checked) return { ok: true, kind: "pantry", name: match.name, already: true, store };
    await db.repo<Item>(INVENTORY).mutate(match.id, () => ({ needNow: true, addedBy, checked: false }));
    await log(db, actor, "list", itemEntity(match), [], now);
    return { ok: true, kind: "pantry", name: match.name, already: false, store };
  }
  const store = (await listStores(db)).length === 0 ? "" : NO_STORE_TITLE;
  const repo = db.repo<OneOff>(ONE_OFFS);
  const existing = (await repo.list()).find((o) => !o.mealId && sameName(o.name, clean));
  if (existing && !existing.checked) return { ok: true, kind: "oneoff", name: clean, already: true, store };
  if (existing) await repo.update(existing.id, { checked: false });
  else {
    const created = await repo.create({ name: clean, checked: false, addedBy, createdAt: now.toISOString() });
    await log(db, actor, "list", itemEntity(created), [], now);
  }
  return { ok: true, kind: "oneoff", name: clean, already: false, store };
}

/** The stock fields a finish changes. */
export type StockValues = { amount: number; state: StockState; needNow: boolean; checked: boolean };

/** What we need to put things back. Kept on the server: the phone only holds the id. */
export type Undo = {
  /** "" when no expense was logged. */
  expenseId: string;
  /** More expenses of the same finish (a trip with priced project items is split). */
  extraExpenseIds?: string[];
  /** `before`: what to restore. `after`: what the finish wrote; an item that changed since is left alone. */
  items: { id: string; before: StockValues; after: StockValues }[];
  /** Project items that were ticked and are now bought. */
  projectIds: string[];
  /** Project items whose price became what was paid. Undo restores `before` if the price is still `after`. */
  projectPrices?: { id: string; before: number | null; after: number }[];
  /** One-offs that were bought (they are gone now). */
  oneOffs: { name: string; addedBy: string; createdAt: string; mealId?: string; mealKey?: string; group?: string }[];
};

/** A stored undo record. */
export type UndoRecord = Undo & { id: string; createdAt: string; by: string };

export const UNDO = "shopping-undo";
/** The undo toast stays until tapped or closed; the server still allows undo only this long after a finish. */
export const UNDO_WINDOW_SECONDS = 30 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ERRORS = {
  name: `צריך שם (עד ${MAX_NAME_LENGTH} תווים)`,
  nothing: "הקנייה כבר נשמרה",
  amount: "הסכום צריך להיות גדול מאפס, עד שתי ספרות אחרי הנקודה",
} as const;

/** The message for a bad amount: "too big" for a huge one, else the format message. */
export function amountError(raw: string): string {
  return isTooBigAmount(raw) ? EXPENSE_ERRORS.amountTooBig : ERRORS.amount;
}

/** `bought`: names of the one-off lines that were bought, to offer "save to pantry". */
export type FinishResult = { ok: true; count: number; undoId: string; bought: string[]; names: string[] } | { ok: false; error: string };

/** Expense category of some lines: home only when every line is a project item, else groceries (pantry and one-off lines). */
export function linesCategory(lines: readonly Pick<Line, "key">[]): typeof GROCERIES | typeof HOME {
  return lines.length > 0 && lines.every((l) => l.key.startsWith("p:")) ? HOME : GROCERIES;
}

export const MAX_TRIP_NOTE = 120;
const TRIP_NAMES = 3;

/**
 * The expense note of a trip (#781): "שופרסל: לחם, קוטג׳, אורז ועוד 2". Without a store: "קניות: לחם, קוטג׳".
 * First 3 names, then "ועוד N". Never longer than 120 characters.
 */
export function expenseNote(store: string, names: readonly string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  const head = store === "" ? "קניות" : store;
  if (clean.length === 0) return head;
  const shown = clean.slice(0, TRIP_NAMES);
  const rest = clean.length - shown.length;
  const text = `${head}: ${shown.join(", ")}${rest > 0 ? ` ועוד ${rest}` : ""}`;
  return text.length > MAX_TRIP_NOTE ? `${text.slice(0, MAX_TRIP_NOTE - 1).trimEnd()}…` : text;
}

export type ProjectPrice = { project: string; price: number };
export type ExpensePart = { agorot: number; category: typeof GROCERIES | typeof HOME; note: string };

/**
 * Split the trip's sum when ticked project items have prices: one expense per project (home category,
 * the note names the project), the rest as before. Null (keep one expense) when no project item has a
 * price or the sum is less than those prices.
 */
export function splitExpense(total: number, priced: readonly ProjectPrice[], ticked: readonly Pick<Line, "key" | "name">[], store: string): ExpensePart[] | null {
  const spent = priced.reduce((s, p) => s + p.price, 0);
  if (priced.length === 0 || total < spent) return null;
  const byProject = new Map<string, number>();
  for (const p of priced) byProject.set(p.project, (byProject.get(p.project) ?? 0) + p.price);
  const parts: ExpensePart[] = [...byProject].map(([project, agorot]) => ({
    agorot,
    category: HOME,
    note: [store, `קניות: פרויקט ${project}`].filter(Boolean).join(" · "),
  }));
  const rest = ticked.filter((l) => !l.key.startsWith("p:"));
  if (total > spent) {
    parts.push({ agorot: total - spent, category: linesCategory(rest), note: expenseNote(store, rest.map((l) => l.name)) });
  }
  return parts;
}

export type ProjectLine = { id: string; project: string; price: number | null };

/**
 * Only project items were ticked: the whole sum is theirs. Each item gets a share of the sum,
 * by its planned price (equal shares when none has a price). Returns the new price per item and one
 * expense part per project. The cents left over go to the first item.
 */
export function allocateToProjects(total: number, lines: readonly ProjectLine[], store: string): { prices: { id: string; agorot: number }[]; parts: ExpensePart[] } {
  const weights = lines.map((l) => l.price ?? 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = lines.map((_, i) => (sum > 0 ? Math.floor((total * weights[i]) / sum) : Math.floor(total / lines.length)));
  shares[0] += total - shares.reduce((a, b) => a + b, 0);
  const byProject = new Map<string, number>();
  lines.forEach((l, i) => byProject.set(l.project, (byProject.get(l.project) ?? 0) + shares[i]));
  return {
    prices: lines.map((l, i) => ({ id: l.id, agorot: shares[i] })),
    parts: [...byProject].map(([project, agorot]) => ({
      agorot,
      category: HOME,
      note: [store, `קניות: פרויקט ${project}`].filter(Boolean).join(" · "),
    })),
  };
}

/**
 * "סיימנו קניות" for one store: ticked items go back to stock (counted: amount = at least want,
 * not counted: יש), ticked project items are bought. With a sum, one expense is logged.
 * Unticked items stay on the list.
 */
export async function finishShopping(
  db: Db,
  input: { storeId: string; amount: string; paidBy: string },
  now: Date = new Date(),
): Promise<FinishResult> {
  const amountText = input.amount.trim();
  if (amountText !== "" && parseAmountToAgorot(amountText) === undefined) return { ok: false, error: amountError(amountText) };

  const sections = await loadSections(db);
  const section = sections.find((s) => s.storeId === input.storeId);
  const ticked = section ? sectionLines(section).filter((l) => l.checked) : [];
  if (!section || ticked.length === 0) return { ok: false, error: ERRORS.nothing };

  const inventory = db.repo<Item>(INVENTORY);
  const undo: Undo = { expenseId: "", items: [], projectIds: [], oneOffs: [] };
  const undoRepo = db.repo<UndoRecord>(UNDO);
  // Old records are not needed: clear them now, no extra job.
  for (const old of await undoRepo.list({ where: [{ field: "createdAt", op: "<", value: new Date(now.getTime() - DAY_MS).toISOString() }] })) {
    await undoRepo.delete(old.id);
  }
  const stock = await listItems(db);

  if (amountText !== "") {
    const store = section.storeId === "" ? "" : section.title;
    const projectRepo = db.repo<ProjectItem>(PROJECT_ITEMS);
    const total = parseAmountToAgorot(amountText)!;
    const priced: ProjectPrice[] = [];
    const projectLines: ProjectLine[] = [];
    for (const g of section.groups) {
      for (const l of g.lines.filter((x) => x.checked && x.key.startsWith("p:"))) {
        const item = (await projectRepo.get(l.key.slice(2)))!;
        const project = g.title.replace(/^פרויקט: /, "");
        if (item.price) priced.push({ project, price: item.price });
        projectLines.push({ id: item.id, project, price: item.price });
      }
    }
    let parts: ExpensePart[] | null;
    if (projectLines.length > 0 && projectLines.length === ticked.length) {
      // Only project items: the whole sum is theirs, and the items show what was really paid.
      const split = allocateToProjects(total, projectLines, store);
      parts = split.parts;
      undo.projectPrices = [];
      for (const p of split.prices) {
        const before = projectLines.find((l) => l.id === p.id)!.price;
        if (before !== p.agorot) {
          await projectRepo.update(p.id, { price: p.agorot });
          undo.projectPrices.push({ id: p.id, before, after: p.agorot });
        }
      }
    } else {
      parts = splitExpense(total, priced, ticked, store);
    }
    const ids: string[] = [];
    for (const part of parts ?? [{ agorot: parseAmountToAgorot(amountText)!, category: linesCategory(ticked), note: expenseNote(store, ticked.map((l) => l.name)) }]) {
      // The amount was checked above and the notes are short, so this always works.
      const added = await addExpense(db, input.paidBy, { amount: (part.agorot / 100).toFixed(2), category: part.category, note: part.note }, now);
      ids.push((added as { expense: Expense }).expense.id);
    }
    undo.expenseId = ids[0];
    if (ids.length > 1) undo.extraExpenseIds = ids.slice(1);
  }

  for (const line of ticked) {
    const id = line.key.slice(2);
    if (line.key.startsWith("p:")) {
      await db.repo<ProjectItem>(PROJECT_ITEMS).mutate(id, () => ({ done: true, checked: false }));
      undo.projectIds.push(id);
      continue;
    }
    if (line.key.startsWith("o:")) {
      const repo = db.repo<OneOff>(ONE_OFFS);
      for (const oneId of oneOffIds(line.key)) {
        const one = (await repo.get(oneId))!;
        undo.oneOffs.push({
          name: one.name,
          addedBy: one.addedBy,
          createdAt: one.createdAt,
          ...(one.mealId ? { mealId: one.mealId, mealKey: one.mealKey, group: one.group } : {}),
        });
        await repo.delete(oneId);
        // The meal learns it was bought, so the next sync does not put the line back.
        if (one.mealId && one.mealKey) await setMealOverride(db, one.mealId, one.mealKey, "have");
      }
      continue;
    }
    const item = stock.find((i) => i.id === id)!;
    const restocked = Math.max(item.amount, item.want);
    const written = await inventory.mutate(id, () => (item.counted ? { amount: restocked, needNow: false, checked: false } : { state: "have", needNow: false, checked: false }));
    undo.items.push({ id, before: stockValues(item), after: stockValues(written!) });
    const change = item.counted
      ? { field: "have", from: formatQuantity(item.amount), to: formatQuantity(restocked) }
      : { field: "state", from: STATE_LABELS[item.state], to: STATE_LABELS.have };
    await log(db, input.paidBy, "restock", itemEntity(item), change.from === change.to ? [] : [change], now);
  }
  await recordBought(db, ticked.map((l) => l.name), now);
  const bought = undo.oneOffs.map((o) => o.name).filter((n, i, all) => all.indexOf(n) === i && !findPantryItem(stock, n));
  const record = await undoRepo.create({ ...undo, createdAt: now.toISOString(), by: input.paidBy });
  return { ok: true, count: ticked.length, undoId: record.id, bought, names: ticked.map((l) => l.name) };
}

/** "לשמור במלאי?" after shopping: the bought one-offs become pantry items (stocked: 1). Names already in the pantry are skipped. Returns how many were saved. */
export async function saveBoughtToPantry(db: Db, names: readonly string[], by: string, actor = "", now: Date = new Date()): Promise<number> {
  let saved = 0;
  for (const raw of names.slice(0, 30)) {
    const name = squash(raw);
    if (!name || findPantryItem(await listItems(db), name)) continue;
    const category = guessCategory(name) ?? DEFAULT_CATEGORY;
    const added = await addItem(db, { name, category, place: suggestPlace(category, null), amount: "1", want: "1", counted: "yes" }, now, by, actor);
    if (added.ok) saved += 1;
  }
  return saved;
}

const stockValues = (i: StockValues): StockValues => ({ amount: i.amount, state: i.state, needNow: i.needNow, checked: i.checked });
const sameValues = (a: StockValues, b: StockValues) => a.amount === b.amount && a.state === b.state && a.needNow === b.needNow && a.checked === b.checked;

/**
 * Undo one finish, by the id `finishShopping` returned. Only the same person, within `UNDO_WINDOW_SECONDS`.
 * Items and project lines that changed since the finish are left alone.
 * Returns false when there is nothing to undo.
 */
export async function undoFinish(db: Db, undoId: string, by: string, now: Date = new Date()): Promise<boolean> {
  const repo = db.repo<UndoRecord>(UNDO);
  const undo = await repo.get(String(undoId));
  if (!undo || undo.by !== by) return false;
  // One undo per record, even when two taps arrive together.
  await repo.delete(undo.id);
  if (now.getTime() - Date.parse(undo.createdAt) > UNDO_WINDOW_SECONDS * 1000) return false;
  for (const expenseId of [undo.expenseId, ...(undo.extraExpenseIds ?? [])].filter(Boolean)) {
    // Only a shopping expense can be undone here.
    const expense: Expense | undefined = await getExpense(db, expenseId);
    // The note names the store and items now (#781), so the category is the check.
    if (expense && (expense.category === GROCERIES || expense.category === HOME)) await deleteExpense(db, expenseId);
  }
  for (const i of undo.items) {
    await db.repo<Item>(INVENTORY).mutate(i.id, (current) => (sameValues(current, i.after) ? stockValues(i.before) : undefined));
  }
  for (const id of undo.projectIds) {
    await db.repo<ProjectItem>(PROJECT_ITEMS).mutate(id, (p) => (p.done && !p.checked ? { done: false, checked: true } : undefined));
  }
  for (const p of undo.projectPrices ?? []) {
    await db.repo<ProjectItem>(PROJECT_ITEMS).mutate(p.id, (current) => (current.price === p.after ? { price: p.before } : undefined));
  }
  for (const o of undo.oneOffs) {
    const saved = o.mealId ? undefined : findPantryItem(await listItems(db), o.name);
    if (saved) {
      // Saved to the pantry after the shop: the item takes the line's place, ticked.
      await db.repo<Item>(INVENTORY).mutate(saved.id, () => ({ needNow: true, checked: true }));
      continue;
    }
    await db.repo<OneOff>(ONE_OFFS).create({ ...o, checked: true });
    if (o.mealId && o.mealKey) await setMealOverride(db, o.mealId, o.mealKey, "buy");
  }
  return true;
}

/** Force one ingredient of a meal to "have" or "buy" (the same as a tap on the meal page). A deleted meal is ignored. */
async function setMealOverride(db: Db, mealId: string, key: string, status: "have" | "buy"): Promise<void> {
  await db.repo<Meal>("meals").mutate(mealId, (m) => ({ overrides: { ...m.overrides, [key]: status } }));
}

/** Every line of the list, in the order shown. */
export function allLines(sections: readonly Section[]): Line[] {
  return sections.flatMap(sectionLines);
}

/** The list without project groups: what the kitchen is missing (project items belong to their project). */
export function kitchenLines(sections: readonly Section[]): Line[] {
  return sections.flatMap((s) => s.groups.filter((g) => !g.project).flatMap((g) => g.lines));
}

/**
 * "Save to pantry" on a one-off line: the new pantry item takes its place on the list
 * (the line goes away). Returns false when the line is not a plain one-off any more.
 */
export async function promoteOneOff(db: Db, oneOffId: string, itemId: string, by: string, actor = "", now: Date = new Date()): Promise<boolean> {
  const repo = db.repo<OneOff>(ONE_OFFS);
  const one = await repo.get(oneOffId);
  if (!one || one.mealId) return false;
  await repo.delete(oneOffId);
  await addToList(db, itemId, by, actor, now);
  return true;
}

/** A new pantry item with the name of a plain one-off line takes the line's place on the list. Returns true when it did. */
export async function takeOverOneOff(db: Db, name: string, itemId: string, by: string, actor = "", now: Date = new Date()): Promise<boolean> {
  const one = (await db.repo<OneOff>(ONE_OFFS).list()).find((o) => !o.mealId && sameName(o.name, name));
  return one ? promoteOneOff(db, one.id, itemId, by, actor, now) : false;
}

/** Remember what was bought (one record per name, newest date wins). Records past the window are dropped. */
export async function recordBought(db: Db, names: readonly string[], now: Date = new Date()): Promise<void> {
  const repo = db.repo<Bought>(BOUGHT);
  const all = await repo.list();
  const cutoff = now.getTime() - RECENT_DAYS * DAY_MS;
  for (const old of all.filter((b) => Date.parse(b.boughtAt) < cutoff)) await repo.delete(old.id);
  const kept = all.filter((b) => Date.parse(b.boughtAt) >= cutoff);
  for (const raw of names) {
    const name = squash(raw);
    if (!name) continue;
    const same = kept.find((b) => sameName(b.name, name));
    if (same) await repo.update(same.id, { boughtAt: now.toISOString() });
    else kept.push(await repo.create({ name, boughtAt: now.toISOString() }));
  }
}

/** Names for the chips: bought in the last weeks, newest first, not already on the list, at most MAX_RECENT. */
export function recentChips(bought: readonly Bought[], sections: readonly Section[], now: Date = new Date()): string[] {
  const cutoff = now.getTime() - RECENT_DAYS * DAY_MS;
  // Ticked lines are still on the list (for example after "undo" on a finish), so they get no chip either.
  const onList = allLines(sections).map((l) => l.name);
  return bought
    .filter((b) => Date.parse(b.boughtAt) >= cutoff && !onList.some((n) => sameName(n, b.name)))
    .sort((a, b) => b.boughtAt.localeCompare(a.boughtAt) || a.name.localeCompare(b.name, "he"))
    .slice(0, MAX_RECENT)
    .map((b) => b.name);
}

/** How many suggestions show under the add box. */
export const MAX_SUGGESTIONS = 5;

/** Names that match what is typed: starts with it first, then a word that starts with it, then contains it. Not the exact name. */
export function suggestNames(typed: string, candidates: readonly string[], max: number = MAX_SUGGESTIONS): string[] {
  const t = squash(typed).toLowerCase();
  if (!t) return [];
  const rank = (name: string): number => {
    const n = name.toLowerCase();
    if (n === t) return -1;
    if (n.startsWith(t)) return 0;
    if (n.split(" ").some((w) => w.startsWith(t))) return 1;
    return n.includes(t) ? 2 : -1;
  };
  const seen = new Set<string>();
  const out: { name: string; r: number }[] = [];
  for (const raw of candidates) {
    const name = squash(raw);
    const r = rank(name);
    if (r < 0 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, r });
  }
  return out
    .sort((a, b) => a.r - b.r || a.name.localeCompare(b.name, "he"))
    .slice(0, max)
    .map((o) => o.name);
}

/** Pantry names and recently bought one-offs that are not on the list now, for the add box. */
export async function loadSuggestionNames(db: Db, sections: readonly Section[], known?: Item[]): Promise<string[]> {
  const [items, bought] = await Promise.all([known ?? listItems(db),db.repo<Bought>(BOUGHT).list()]);
  const onList = allLines(sections).filter((l) => !l.checked).map((l) => l.name);
  return [...items.map((i) => i.name), ...bought.map((b) => b.name)].filter((n) => !onList.some((o) => sameName(o, n)));
}

/** The chips for the page. */
export async function loadRecentChips(db: Db, sections: readonly Section[], now: Date = new Date()): Promise<string[]> {
  return recentChips(await db.repo<Bought>(BOUGHT).list(), sections, now);
}

