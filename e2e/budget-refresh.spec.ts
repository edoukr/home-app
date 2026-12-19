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

test("two people saving budgets from stale forms keep each other's changes", async ({ page, context }) => {
  await signIn(page);
  const other = await context.newPage();
  await page.goto("/expenses/budgets");
  await other.goto("/expenses/budgets");
  await page.getByLabel("רכב").fill("600");
  await other.getByLabel("בית").fill("900");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await other.getByRole("button", { name: "שמירה" }).click();
  await expect(other).toHaveURL(/\/expenses$/);
  await page.goto("/expenses/budgets");
  await expect(page.getByLabel("רכב")).toHaveValue("600");
  await expect(page.getByLabel("בית")).toHaveValue("900");

  // The store is shared with other specs: clear what this one set.
  await page.getByLabel("רכב").fill("");
  await page.getByLabel("בית").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});
