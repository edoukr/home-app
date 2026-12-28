"use client";

import { otherStores } from "@/lib/store-options";

export type StoreOption = { id: string; name: string };

/** Which store a to-buy item is bought at. The empty option is the project's usual store. */
export function StoreSelect({
  stores,
  defaultStore = "",
  defaultValue = "",
  onChange,
}: {
  stores: readonly StoreOption[];
  /** Name of the project-default store. */
  defaultStore?: string;
  defaultValue?: string;
  onChange?: (storeId: string) => void;
}) {
  return (
    <select
      name="storeId"
      defaultValue={defaultValue}
      onChange={onChange && ((ev) => onChange(ev.currentTarget.value))}
      aria-label="איפה קונים (לא חובה)"
      className="proj-store"
    >
      <option value="">{defaultStore ? `${defaultStore} (רגיל)` : "בלי חנות"}</option>
      {otherStores(stores, defaultStore).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
