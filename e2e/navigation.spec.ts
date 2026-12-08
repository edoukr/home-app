import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("budgets opened from ניהול: back and save return to ניהול", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: /^תקציב חודשי/ }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets\?from=%2Fsettings$/);
  await expect(page.getByRole("link", { name: "→ ניהול" })).toBeVisible();
  await shot(page, "budgets-back-to-settings");
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.getByRole("link", { name: /^תקציב חודשי/ }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("budgets opened from הוצאות: save lands on הוצאות", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByRole("button", { name: "תקציב", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets\?from=%2Fexpenses$/);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});

test("shopping list: back goes to home or מלאי, wherever it was opened from", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping\?from=%2F$/);
  await page.getByRole("link", { name: "→ כל החדרים" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/inventory/shopping?from=%2Finventory");
  await page.getByRole("link", { name: "→ מטבח" }).click();
  await expect(page).toHaveURL(/\/inventory$/);

  // The קניות tab is a sibling of מלאי: back goes home.
  await page.goto("/");
  await page.getByRole("link", { name: /מלאי/ }).first().click();
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping\?from=%2F$/);
  await page.getByRole("link", { name: "→ כל החדרים" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("without from, back goes to the page before in this tab, else the default", async ({ page }) => {
  await signIn(page);
  // Came from ניהול by a plain link: back returns there.
  await page.goto("/settings");
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);

  // Opened directly (no earlier page in the tab): the default parent.
  const fresh = await page.context().newPage();
  await fresh.goto("/expenses/budgets");
  await expect(fresh.getByRole("link", { name: "→ משרד" })).toHaveAttribute("href", "/expenses");
});

test("an outside from falls back to the default", async ({ page }) => {
  await signIn(page);
  for (const bad of ["//evil.com", "https://x"]) {
    await page.goto(`/expenses/budgets?from=${encodeURIComponent(bad)}`);
    await expect(page.getByRole("link", { name: "→ משרד" })).toHaveAttribute("href", "/expenses");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
  }
});

test("round trip: מלאי → רשימת קניות → מלאי → back lands on home, not the list", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: /מלאי/ }).first().click();
  await expect(page).toHaveURL(/\/inventory$/);
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping/);
  await page.getByRole("button", { name: "מלאי", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  // The room page has no back link: the bottom bar's בית goes home.
  await expect(page.locator("a.back")).toHaveCount(0);
  await page.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  // And the browser's own back button doesn't loop either.
  await page.goto("/inventory/shopping?from=%2Finventory");
  await page.getByRole("link", { name: "→ מטבח" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await expect(page.locator("a.back")).toHaveCount(0);
});
