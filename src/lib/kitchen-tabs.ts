/** The tabs of the kitchen room. Meals (ארוחות) is added here by its own issue. */
export const KITCHEN_TABS = [
  { key: "inventory", label: "מלאי", href: "/inventory" },
  { key: "shopping", label: "קניות", href: "/inventory/shopping" },
] as const;

export type KitchenTab = (typeof KITCHEN_TABS)[number]["key"];
