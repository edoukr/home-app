import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

const PAGES: [string, string][] = [
  ["/settings", "ניהול · בית"],
  ["/settings/stores", "מקומות קנייה · בית"],
  ["/expenses", "משרד · הוצאות · בית"],
  ["/inventory", "מטבח · מלאי · בית"],
  ["/chores", "שירות · מטלות · בית"],
  ["/privacy", "פרטיות · בית"],
  ["/", "בית"],
];

test("every screen names itself in the tab title, with the app after it", async ({ page }) => {
  await signIn(page);
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  }
});

test("a store's page is titled with the store's name; a deleted store falls back", async ({ page }) => {
  await signIn(page);
  const name = `חנות ${uid()}`;
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.getByRole("link", { name }).first().click();
  await expect(page).toHaveTitle(`${name} · בית`);
  const url = page.url();

  await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.goto(url);
  await expect(page.getByTestId("store-gone")).toBeVisible();
  await expect(page).toHaveTitle("עריכת מקום קנייה · בית");
});
