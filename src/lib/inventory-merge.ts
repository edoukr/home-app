import { priceInputText, type Item, type ItemField, type ItemInput } from "@/lib/inventory";
import { explicitStore, type Store } from "@/lib/stores";

export const ITEM_FIELDS: readonly ItemField[] = ["name", "place", "category", "amount", "unit", "want", "min", "counted", "storeId", "price", "note"];

/** The text of each field of the edit form, for an item as it is stored now. */
export function itemFormValues(item: Item, stores: readonly Store[]): Record<ItemField, string> {
  return {
    name: item.name,
    place: item.place,
    category: item.category,
    amount: String(item.amount),
    unit: item.unit,
    want: String(item.want),
    min: String(item.min),
    counted: item.counted ? "yes" : "no",
    storeId: explicitStore(item, [...stores])?.id ?? "",
    price: priceInputText(item.price),
    note: item.note,
  };
}

/**
 * An edit form changes only what its person changed. A field equal to what the form was opened
 * with takes the stored value now, so an old open form does not undo someone else's save (#1025).
 * `base` missing (no snapshot sent): the form wins in full.
 */
export function mergeItemEdit(base: Partial<Record<ItemField, string>> | undefined, submitted: ItemInput, current: ItemInput): ItemInput {
  if (!base) return submitted;
  const out: ItemInput = { ...submitted };
  for (const k of ITEM_FIELDS) if (base[k] !== undefined && base[k] === submitted[k]) out[k] = current[k];
  return out;
}
