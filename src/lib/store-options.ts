/**
 * The stores to list after the empty option of a to-buy store select.
 * The empty option already means the project's usual store, so that store is not listed twice.
 */
export function otherStores<T extends { name: string }>(stores: readonly T[], defaultStore = ""): T[] {
  return defaultStore ? stores.filter((s) => s.name !== defaultStore) : [...stores];
}
