import { expect, test } from "@playwright/test";
import { hydrateOnGoto, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chore form: empty name shows the Hebrew error, not the browser bubble", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/new");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "כותבים שם" })).toBeVisible();
  await expect(page).toHaveURL(/\/chores\/new/);
});

test("house book form: empty name shows the Hebrew error", async ({ page }) => {
  await signIn(page);
  await page.goto("/house-book/new");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "כותבים שם" })).toBeVisible();
});
