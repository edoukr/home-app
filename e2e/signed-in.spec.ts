import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("signed-in user sees the floor plan", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "היי Test" })).toBeVisible();
  await expect(page.getByRole("link", { name: /הוצאות/ })).toBeVisible();
});

test("signed-in user can open a room", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: /הוצאות/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByRole("heading", { name: "הוצאות" })).toBeVisible();
});

test("unknown email cannot use the test sign-in", async ({ page }) => {
  await signIn(page, "stranger@example.com");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});
