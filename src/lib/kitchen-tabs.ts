/** The tabs of the kitchen room (see #184). */
export const KITCHEN_TABS = [
  { key: "inventory", label: "מלאי", href: "/inventory" },
  { key: "shopping", label: "קניות", href: "/inventory/shopping" },
  { key: "meals", label: "ארוחות", href: "/meals" },
] as const;

export type KitchenTab = (typeof KITCHEN_TABS)[number]["key"];
