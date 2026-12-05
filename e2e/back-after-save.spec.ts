import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// After a save the form must not stay in history: back goes to the screen before the form.

// Not an expense: other specs assert expense totals, and tests run in parallel on shared data.
test("store: back after save skips the blank form", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name: "מקום קנייה חדש" }).click();
  await expect(page).toHaveURL(/\/settings\/stores\/new/);
  await page.getByLabel("שם").first().fill(`חנות ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/stores/);
  await expect(page).not.toHaveURL(/\/new/);
});

test("project: back after create skips the blank form", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.getByRole("link", { name: "+ פרויקט" }).click();
  await page.getByLabel("שם הפרויקט").fill(`חזרה ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\?added=1$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/projects$/);
});

test("kitchen: back after adding an item goes to the stock list, not the form", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByRole("link", { name: "+ פריט" }).click();
  await page.getByLabel("שם").fill(`לחם ${Date.now()}`);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio").first().check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goBack();
  await expect(page).toHaveURL(/\/inventory$/);
});
