import { expect, test } from "@playwright/test";
import { signIn, waitHydrated } from "./helpers";

// A full prefetch of a tab renders it with its data on the server (#1132): only a touch may start one.
test("office tabs: the other tabs load in full only when a finger touches one", async ({ page }) => {
  await signIn(page);
  const full: string[] = [];
  page.on("request", (r) => {
    const h = r.headers();
    if (h["rsc"] && !h["next-router-prefetch"] && /\/expenses\/(trends|bills|budgets)/.test(r.url())) full.push(r.url());
  });
  await page.goto("/expenses");
  await waitHydrated(page);
  await page.waitForTimeout(1500);
  expect(full).toEqual([]);

  await page.getByRole("button", { name: "מגמות", exact: true }).dispatchEvent("pointerdown");
  await expect.poll(() => full.some((u) => u.includes("/expenses/trends"))).toBe(true);
  expect(full.some((u) => u.includes("from="))).toBe(false);
});
