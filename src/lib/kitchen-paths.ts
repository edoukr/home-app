/**
 * Pages to refresh after a pantry change (Edo, 2026-12-16, #1065): only the kitchen pages and
 * the home screen, not the whole layout. Each extra page is a background render.
 */
export const KITCHEN_PAGES: { path: string; type?: "page" }[] = [
  { path: "/" },
  { path: "/inventory" },
  { path: "/inventory/shopping" },
  { path: "/inventory/[id]", type: "page" },
  { path: "/meals" },
  { path: "/meals/[id]", type: "page" },
];

/** Run `revalidate` for each kitchen page and the home screen. */
export function refreshKitchen(revalidate: (path: string, type?: "page") => void): void {
  for (const { path, type } of KITCHEN_PAGES) {
    if (type) revalidate(path, type);
    else revalidate(path);
  }
}
