import { COLLECTION, type AuditEvent } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { CATEGORIES, chipText, listItems } from "@/lib/inventory";
import { listStores, NO_STORE_LABEL, storeLabel } from "@/lib/stores";

export type ItemsFilter = { q?: string; category?: string; store?: string; status?: string };

export type ItemRow = {
  id: string;
  name: string;
  /** "1 מתוך 3" or "יש". */
  quantity: string;
  category: string;
  store: string;
  /** Deleted: no page to open. */
  removed: boolean;
};

export const STATUSES = ["active", "removed"] as const;
export const STATUS_NAMES: Record<(typeof STATUSES)[number], string> = { active: "במלאי", removed: "הוסרו" };

export type ItemsView = {
  rows: ItemRow[];
  count: number;
  stores: string[];
  categories: readonly string[];
  filter: { q: string; category: string; store: string; status: string };
};

/** Every item, also the removed ones (read from their delete events, newest delete first), filtered. */
export async function loadAllItems(db: Db, filter: ItemsFilter = {}): Promise<ItemsView> {
  const [items, stores, events] = await Promise.all([
    listItems(db),
    listStores(db),
    db.repo<AuditEvent>(COLLECTION).list({ where: [{ field: "section", op: "==", value: "inventory" }] }),
  ]);
  const live = new Set(items.map((i) => i.id));
  const removedRows = new Map<string, ItemRow>();
  for (const e of events.filter((x) => x.action === "delete" && x.snapshot && !live.has(x.entityId)).sort((a, b) => b.at.localeCompare(a.at))) {
    const s = e.snapshot!;
    if (!removedRows.has(e.entityId)) {
      removedRows.set(e.entityId, { id: e.entityId, name: e.label, quantity: s.quantity, category: s.category, store: s.store, removed: true });
    }
  }
  const all: ItemRow[] = [
    ...items
      .sort((a, b) => a.name.localeCompare(b.name, "he"))
      .map((i) => ({
        id: i.id,
        name: i.name,
        quantity: chipText(i),
        category: i.category,
        store: storeLabel(i, stores) || NO_STORE_LABEL,
        removed: false,
      })),
    ...[...removedRows.values()].sort((a, b) => a.name.localeCompare(b.name, "he")),
  ];

  const q = (filter.q ?? "").trim().toLowerCase();
  const category = CATEGORIES.find((c) => c === filter.category) ?? "";
  const storeNames = [...new Set([...stores.map((s) => s.name), NO_STORE_LABEL, ...all.map((r) => r.store)])];
  const store = storeNames.find((s) => s === filter.store) ?? "";
  const status = STATUSES.find((s) => s === filter.status) ?? "";

  const rows = all.filter(
    (r) =>
      (!category || r.category === category) &&
      (!store || r.store === store) &&
      (!status || r.removed === (status === "removed")) &&
      (!q || `${r.name} ${r.category} ${r.store}`.toLowerCase().includes(q)),
  );
  return { rows, count: rows.length, stores: storeNames, categories: CATEGORIES, filter: { q: filter.q ?? "", category, store, status } };
}
