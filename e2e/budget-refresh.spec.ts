import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("saving a budget shows the new number on ניהול at once", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  const row = page.getByRole("link", { name: /^תקציב חודשי/ });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/expenses\/budgets/);
  await page.getByLabel("מכולת").fill("3137");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("link", { name: /^תקציב חודשי/ })).toContainText("3,137");
});
