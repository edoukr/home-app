import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("store deleted on the other phone: the tap says so and stays in ניהול", async ({ page, context }) => {
  await signIn(page);
  const name = `ירקן ${uid()}`;
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("radio", { name: "חנות" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  const other = await context.newPage();
  await other.goto("/settings/stores");
  await other.getByRole("link", { name }).first().click();
  await other.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await other.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(other.getByRole("link", { name })).toHaveCount(0);

  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { name: "מקום הקנייה נמחק", level: 1 })).toBeVisible();
  await shot(page, "store-deleted-tap");
  await page.getByTestId("store-gone").getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});

test("item deleted from the pantry: its history page says so and links back", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/items/does-not-exist");
  await expect(page.getByRole("heading", { name: "הפריט נמחק", level: 1 })).toBeVisible();
  await page.getByTestId("item-gone").getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/learned/);
});
