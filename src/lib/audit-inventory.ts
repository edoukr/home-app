import { recordBatched, recordEvent, type Action, type Change, type Snapshot, type Source } from "@/lib/audit";
import { daysOf, daysText, EFFORT_LABELS, type Chore } from "@/lib/chores";
import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { chipText, type Item } from "@/lib/inventory";
import { NO_STORE_LABEL, storeLabel, type Store } from "@/lib/stores";
import { formatQuantity } from "@/lib/units";

/** Fields of an item that people edit. `store` is the store name, `price` is agorot or null. */
export type ItemFields = Pick<Item, "name" | "place" | "category" | "unit" | "want" | "min" | "counted" | "price" | "note" | "amount"> & { store: string };

function diff(out: Change[], field: string, from: string, to: string) {
  if (from !== to) out.push({ field, from, to });
}

const price = (p: number | null) => (p === null ? "—" : formatShekel(p));
const yesNo = (b: boolean) => (b ? "כן" : "לא");

/** Before -> after for an item edit. The amounts only count while the item is counted. */
export function itemChanges(before: ItemFields, after: ItemFields): Change[] {
  const out: Change[] = [];
  diff(out, "name", before.name, after.name);
  diff(out, "place", before.place, after.place);
  diff(out, "category", before.category, after.category);
  diff(out, "unit", before.unit, after.unit);
  diff(out, "counted", yesNo(before.counted), yesNo(after.counted));
  if (before.counted && after.counted) {
    diff(out, "have", formatQuantity(before.amount), formatQuantity(after.amount));
    diff(out, "min", formatQuantity(before.min), formatQuantity(after.min));
    diff(out, "want", formatQuantity(before.want), formatQuantity(after.want));
  }
  diff(out, "store", before.store || "—", after.store || "—");
  diff(out, "price", price(before.price), price(after.price));
  diff(out, "note", before.note || "—", after.note || "—");
  return out;
}

type ChoreFields = Pick<Chore, "name" | "intervalDays" | "effort" | "minutes" | "weekday" | "weekdays">;

/** Before -> after for a chore edit. */
export function choreChanges(before: ChoreFields, after: ChoreFields): Change[] {
  const out: Change[] = [];
  const day = (c: ChoreFields) => (daysOf(c).length === 0 ? "—" : daysText(daysOf(c)));
  diff(out, "name", before.name, after.name);
  diff(out, "interval", String(before.intervalDays), String(after.intervalDays));
  diff(out, "effort", EFFORT_LABELS[before.effort], EFFORT_LABELS[after.effort]);
  diff(out, "minutes", String(before.minutes ?? "—"), String(after.minutes ?? "—"));
  diff(out, "weekday", day(before), day(after));
  return out;
}

/** What the full list shows for a removed item. */
export function itemSnapshot(item: Item, stores: readonly Store[]): Snapshot {
  return {
    quantity: chipText(item),
    category: item.category,
    store: storeLabel(item, stores) || NO_STORE_LABEL,
    place: item.place,
  };
}

export type Entity = { section: "inventory" | "chores"; id: string; name: string };
export const itemEntity = (item: Pick<Item, "id" | "name">): Entity => ({ section: "inventory", id: item.id, name: item.name });
export const choreEntity = (chore: Pick<Chore, "id" | "name">): Entity => ({ section: "chores", id: chore.id, name: chore.name });

/** One event, only when we know who did it (an email). */
export async function log(
  db: Db,
  actor: string,
  action: Action,
  entity: Entity,
  changes: Change[] = [],
  now: Date = new Date(),
  snapshot?: Snapshot,
  source: Source = "ידני",
): Promise<void> {
  if (!actor) return;
  await recordEvent(db, { section: entity.section, action, entityId: entity.id, label: entity.name, changes, snapshot, actor, source }, now);
}

/** A quantity tap: taps on the same field within 2 minutes by the same person are one event. */
export async function logTap(
  db: Db,
  actor: string,
  entity: Entity,
  field: "have" | "want",
  from: number,
  to: number,
  now: Date = new Date(),
): Promise<void> {
  if (!actor || from === to) return;
  await recordBatched(
    db,
    {
      section: entity.section,
      action: "quantity",
      entityId: entity.id,
      label: entity.name,
      changes: [{ field, from: formatQuantity(from), to: formatQuantity(to) }],
      actor,
      source: "ידני",
    },
    now,
  );
}
