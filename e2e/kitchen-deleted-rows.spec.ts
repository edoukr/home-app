import { expect, test } from "@playwright/test";
import { pickCategory, shot, signIn, uid } from "./helpers";

test("pantry item deleted on the other phone: the tap says so and stays in the kitchen", async ({ page, context }) => {
  await signIn(page);
  const name = `קטשופ ${uid()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" }).check();
  await pickCategory(page, "אחר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page).toHaveURL(/\/inventory\/[^/?]+/);
  const url = page.url();

  const other = await context.newPage();
  await other.goto(url);
  await other.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(other).toHaveURL(/\/inventory(\?|$)/);

  await page.goto(url);
  await expect(page.getByRole("heading", { name: "הפריט נמחק", level: 1 })).toBeVisible();
  await shot(page, "pantry-item-deleted-tap");
  await page.getByTestId("item-gone").getByRole("link", { name: "פריט חדש" }).click();
  await expect(page).toHaveURL(/\/inventory\/new/);
});

test("meal deleted on the other phone: the tap says so and stays in the kitchen", async ({ page, context }) => {
  await signIn(page);
  const name = `ארוחה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/(?!new)[^/?]+/);
  const url = page.url();

  const other = await context.newPage();
  await other.goto(url);
  await other.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(other).toHaveURL(/\/meals(\?|$)/);

  await page.goto(url);
  await expect(page.getByRole("heading", { name: "הארוחה נמחקה", level: 1 })).toBeVisible();
  await page.getByTestId("meal-gone").getByRole("link", { name: "לארוחות" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await expect(page.getByText(name)).toHaveCount(0);

  await page.goto(`${new URL(url).pathname}/edit`);
  await expect(page.getByRole("heading", { name: "הארוחה נמחקה", level: 1 })).toBeVisible();
});
