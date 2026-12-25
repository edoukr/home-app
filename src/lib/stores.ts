import { logStoreAdded, logStoreDeleted, logStoreEdited } from "@/lib/audit-settings";
import type { Db } from "@/lib/db";
import { compareNames } from "@/lib/name-order";
import { CATEGORIES, COLLECTION as INVENTORY, isCategory, type Category, type Item } from "@/lib/inventory";
import { ITEMS as PROJECT_ITEMS } from "@/lib/projects";

export const KINDS = ["חנות", "אונליין"] as const;
export type StoreKind = (typeof KINDS)[number];
export const DEFAULT_KIND: StoreKind = "חנות";

export const MAX_NAME_LENGTH = 60;
export const MAX_NOTE_LENGTH = 300;
export const MAX_WEBSITE_LENGTH = 200;
export const MAX_SENDERS = 10;

const COLLECTION = "stores";

export type Store = {
  id: string;
  name: string;
  kind: StoreKind;
  /** Full URL, "" when not set. */
  website: string;
  /** "" when not set. */
  note: string;
  /** Inventory categories this store is the default for. A category belongs to at most one store. */
  categories: Category[];
  /** Default store for project to-buy items. At most one store has it. */
  isProjectDefault: boolean;
  /** Lowercase sender emails ("a@b.com") or whole domains ("@b.com") of this store's receipt emails. */
  senders: string[];
  createdAt: string;
  /** Set on every edit. Old stores have none. */
  updatedAt?: string;
};

export type StoreInput = {
  name?: string;
  kind?: string;
  website?: string;
  note?: string;
  categories?: readonly string[];
  isProjectDefault?: boolean;
  /** Comma or newline separated. */
  senders?: string;
};
export type StoreField = keyof StoreInput;
export type StoreErrors = Partial<Record<StoreField, string>>;
export type ValidStore = Omit<Store, "id" | "createdAt">;
export type StoreValidation = { ok: true; value: ValidStore } | { ok: false; errors: StoreErrors };

export const ERRORS = {
  name: `צריך שם (עד ${MAX_NAME_LENGTH} תווים)`,
  nameTaken: "כבר יש מקום קנייה בשם הזה",
  kind: "צריך לבחור סוג",
  website: "כתובת האתר לא תקינה",
  note: `ההערה ארוכה מדי (עד ${MAX_NOTE_LENGTH} תווים)`,
  categories: "יש קטגוריה לא מוכרת",
  sendersTooMany: `אפשר עד ${MAX_SENDERS} שולחים`,
  // Each address sits in an LTR isolate (U+2066 ... U+2069) so "@example.com" keeps its "@" on the left.
  sendersInvalid: "כתובת שולח לא תקינה. אפשר ⁦name@example.com⁩ או ⁦@example.com⁩",
} as const;

export function isKind(value: string): value is StoreKind {
  return (KINDS as readonly string[]).includes(value);
}

/** Trim and collapse inner whitespace: "  שופרסל  דיל " -> "שופרסל דיל". */
export function normalizeName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

const sameName = (a: string, b: string) => normalizeName(a).toLocaleLowerCase("he") === normalizeName(b).toLocaleLowerCase("he");

/** The version of a store a form was opened on. */
export function storeVersion(store: Pick<Store, "createdAt" | "updatedAt">): string {
  return store.updatedAt ?? store.createdAt;
}

export const DELETED_MESSAGE = "מקום הקנייה הזה נמחק בינתיים";

export const STALE_MESSAGE = "מישהו שינה את זה בינתיים. טענו מחדש ונסו שוב";

/** "example.com" -> "https://example.com/". undefined when it is not a web address. */
export function normalizeWebsite(raw: string): string | undefined {
  const text = raw.trim();
  if (text.length > MAX_WEBSITE_LENGTH) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return url.hostname.includes(".") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const SENDER_EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const SENDER_DOMAIN = /^@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export function isSender(value: string): boolean {
  return SENDER_EMAIL.test(value) || SENDER_DOMAIN.test(value);
}

/** "a@b.com, @c.com" -> ["a@b.com", "@c.com"]. Lowercase, no empty parts, no repeats. */
export function parseSenders(raw: string): string[] {
  const parts = raw.split(/[,;\n]/).map((p) => p.trim().toLowerCase()).filter((p) => p !== "");
  return [...new Set(parts)];
}

/** Senders as one editable text, one per line. */
export function sendersText(senders: readonly string[]): string {
  return senders.join("\n");
}

/** The address of a From header: "Shop <a@b.com>" -> "a@b.com". */
export function senderAddress(from: string): string {
  const angle = /<([^<>]*)>/.exec(from);
  return (angle ? angle[1] : from).trim().toLowerCase();
}

/** The store whose senders match the From header: an exact email first, then its domain. */
export function storeForSender(from: string, stores: readonly Store[]): Store | undefined {
  const address = senderAddress(from);
  const at = address.lastIndexOf("@");
  if (at < 0) return undefined;
  const domain = address.slice(at);
  return stores.find((s) => s.senders.includes(address)) ?? stores.find((s) => s.senders.includes(domain));
}

/** Old stores have no senders. */
function withSenders(store: Store): Store {
  return store.senders ? store : { ...store, senders: [] };
}

/** `others` are the other stores: names are unique among all stores. */
export function validateStore(input: StoreInput, others: readonly Store[] = []): StoreValidation {
  const errors: StoreErrors = {};

  const name = normalizeName(input.name ?? "");
  if (!name || name.length > MAX_NAME_LENGTH) errors.name = ERRORS.name;
  else if (others.some((s) => sameName(s.name, name))) errors.name = ERRORS.nameTaken;

  const kind = (input.kind ?? "").trim();
  if (!isKind(kind)) errors.kind = ERRORS.kind;

  const websiteRaw = (input.website ?? "").trim();
  const website = websiteRaw === "" ? "" : normalizeWebsite(websiteRaw);
  if (website === undefined) errors.website = ERRORS.website;

  const note = (input.note ?? "").trim();
  if (note.length > MAX_NOTE_LENGTH) errors.note = ERRORS.note;

  const picked = input.categories ?? [];
  if (!picked.every(isCategory)) errors.categories = ERRORS.categories;
  // Keep the supermarket order and drop repeats.
  const categories = CATEGORIES.filter((c) => picked.includes(c));

  const senders = parseSenders(input.senders ?? "");
  if (senders.length > MAX_SENDERS) errors.senders = ERRORS.sendersTooMany;
  else if (!senders.every(isSender)) errors.senders = ERRORS.sendersInvalid;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, kind: kind as StoreKind, website: website!, note, categories, isProjectDefault: !!input.isProjectDefault, senders } };
}

/** Stores by name. */
export function sortStores(stores: readonly Store[]): Store[] {
  return [...stores].sort((a, b) => compareNames(a.name, b.name) || a.id.localeCompare(b.id));
}

/** The patch that takes `categories` and the project-default flag away from `store`, or undefined when it has none of them. */
export function releasePatch(store: Store, categories: readonly string[], projectDefault: boolean): Partial<Store> | undefined {
  const kept = store.categories.filter((c) => !categories.includes(c));
  const patch: Partial<Store> = {};
  if (kept.length !== store.categories.length) patch.categories = kept;
  if (projectDefault && store.isProjectDefault) patch.isProjectDefault = false;
  return Object.keys(patch).length > 0 ? patch : undefined;
}

/** The store that is the default for this category. */
export function categoryStore(category: string, stores: readonly Store[]): Store | undefined {
  return stores.find((s) => (s.categories as readonly string[]).includes(category));
}

/** The default store of project to-buy items. */
export function projectDefaultStore(stores: readonly Store[]): Store | undefined {
  return stores.find((s) => s.isProjectDefault);
}

type ItemStoreFields = Pick<Item, "storeId" | "store" | "category">;

/**
 * The store the item was set to. An old free-text store that matches a store name counts as set.
 * An id of a deleted store counts as not set.
 */
export function explicitStore(item: Pick<Item, "storeId" | "store">, stores: readonly Store[]): Store | undefined {
  const byId = stores.find((s) => s.id === item.storeId);
  if (byId) return byId;
  return item.store.trim() === "" ? undefined : stores.find((s) => sameName(s.name, item.store));
}

/** Set store, else the default of its category, else none. */
export function effectiveStore(item: ItemStoreFields, stores: readonly Store[]): Store | undefined {
  return explicitStore(item, stores) ?? categoryStore(item.category, stores);
}

/** Store name to show for an item. An old free-text store with no match is kept and shown as is. */
export function storeLabel(item: ItemStoreFields, stores: readonly Store[]): string {
  return explicitStore(item, stores)?.name ?? (item.store.trim() || (categoryStore(item.category, stores)?.name ?? ""));
}

export const NO_STORE_LABEL = "בלי חנות";
export type StoreGroup = { key: string; label: string; items: Item[] };

/** Items by their effective store, stores by name, "בלי חנות" last. Empty groups are left out. */
export function groupByStore(items: readonly Item[], stores: readonly Store[]): StoreGroup[] {
  const sorted = [...items].sort((a, b) => compareNames(a.name, b.name) || a.id.localeCompare(b.id));
  const groups = sortStores(stores).map((s) => ({
    key: s.id,
    label: s.name,
    items: sorted.filter((i) => effectiveStore(i, stores)?.id === s.id),
  }));
  groups.push({ key: "", label: NO_STORE_LABEL, items: sorted.filter((i) => !effectiveStore(i, stores)) });
  return groups.filter((g) => g.items.length > 0);
}

/** Category -> default store name, for the item form. */
export function categoryDefaults(stores: readonly Store[]): Record<string, string> {
  return Object.fromEntries(stores.flatMap((s) => s.categories.map((c) => [c, s.name])));
}

/** The store of a project to-buy item: the one set, else the project default. */
export function projectItemStore(item: { storeId: string }, stores: readonly Store[]): Store | undefined {
  return stores.find((s) => s.id === item.storeId) ?? projectDefaultStore(stores);
}

/** "פירות וירקות, אפייה", or "אין קטגוריות". */
export function categoriesText(store: Pick<Store, "categories">): string {
  return store.categories.length === 0 ? "אין קטגוריות" : store.categories.join(", ");
}

/** Small tags next to a store name: only what is not the default ("אונליין", "ברירת מחדל לפרויקטים"). */
export function storeTags(store: Pick<Store, "kind" | "isProjectDefault">): string[] {
  const tags: string[] = [];
  if (store.kind !== DEFAULT_KIND) tags.push(store.kind);
  if (store.isProjectDefault) tags.push("ברירת מחדל לפרויקטים");
  return tags;
}

/** The muted second line of a store row: categories, then the mail senders when there are any. */
export function storeLine(store: Pick<Store, "categories" | "senders">): string {
  return [categoriesText(store), sendersCount(store)].filter(Boolean).join(" · ");
}

/**
 * The small line on a chip that another store owns: who has it now, or (once ticked) who loses it.
 * "" when nobody else owns it.
 */
export function ownerNote(owner: string | undefined, ticked: boolean): string {
  if (!owner) return "";
  return ticked ? `יעבור לכאן מ${owner}` : `עכשיו: ${owner}`;
}

/** "מייל: שולח אחד" / "מייל: 2 שולחים", or "" when the store has no senders. */
export function sendersCount(store: Pick<Store, "senders">): string {
  const n = store.senders.length;
  return n === 0 ? "" : `מייל: ${n === 1 ? "שולח אחד" : `${n} שולחים`}`;
}

/** Stores the Gmail sync reads from: the ones with at least one sender. */
export function watchedStores(stores: readonly Store[]): Store[] {
  return sortStores(stores.filter((s) => s.senders.length > 0));
}

function repo(db: Db) {
  return db.repo<Store>(COLLECTION);
}

export async function listStores(db: Db): Promise<Store[]> {
  return sortStores((await repo(db).list()).map(withSenders));
}

export async function getStore(db: Db, id: string): Promise<Store | undefined> {
  const store = await repo(db).get(id);
  return store && withSenders(store);
}

/** Take the categories and project-default flag away from every store except `ownerId`. */
async function takeOver(db: Db, ownerId: string, value: ValidStore, now: Date): Promise<void> {
  const others = (await repo(db).list()).filter((s) => s.id !== ownerId);
  await Promise.all(
    others.map(async (s) => {
      const patch = releasePatch(s, value.categories, value.isProjectDefault);
      if (patch) await repo(db).update(s.id, { ...patch, updatedAt: now.toISOString() });
    }),
  );
}

export type AddStoreResult = { ok: true; store: Store } | { ok: false; errors: StoreErrors };

export async function addStore(db: Db, input: StoreInput, now: Date = new Date(), actor = ""): Promise<AddStoreResult> {
  const result = validateStore(input, await repo(db).list());
  if (!result.ok) return result;
  const store = await repo(db).create({ ...result.value, createdAt: now.toISOString() });
  await takeOver(db, store.id, result.value, now);
  await logStoreAdded(db, actor, store, now);
  return { ok: true, store };
}

export type SaveStoreResult = { ok: true } | { ok: false; notFound: true } | { ok: false; stale: true } | { ok: false; errors: StoreErrors };

/** `version` is the `storeVersion` the form was opened on. A different one means someone saved in between. */
export async function updateStore(db: Db, id: string, input: StoreInput, actor = "", now: Date = new Date(), version?: string): Promise<SaveStoreResult> {
  const before = await repo(db).get(id);
  if (!before) return { ok: false, notFound: true };
  if (version !== undefined && version !== storeVersion(before)) return { ok: false, stale: true };
  const result = validateStore(input, (await repo(db).list()).filter((s) => s.id !== id));
  if (!result.ok) return result;
  await repo(db).update(id, { ...result.value, updatedAt: now.toISOString() });
  await takeOver(db, id, result.value, now);
  await logStoreEdited(db, actor, id, withSenders(before), result.value, now);
  return { ok: true };
}

/** Deletes the store. Items and project to-buy items that used it fall back to the defaults. */
export async function deleteStore(db: Db, id: string, actor = "", now: Date = new Date()): Promise<void> {
  const store = actor ? await repo(db).get(id) : undefined;
  for (const collection of [INVENTORY, PROJECT_ITEMS]) {
    const users = await db.repo<{ id: string; storeId?: string }>(collection).list({ where: [{ field: "storeId", op: "==", value: id }] });
    await Promise.all(users.map((u) => db.repo<{ id: string; storeId?: string }>(collection).update(u.id, { storeId: "" })));
  }
  await repo(db).delete(id);
  if (store) await logStoreDeleted(db, actor, store, now);
}
