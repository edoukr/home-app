import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("budgets opened from ניהול: back and save return to ניהול", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: /^תקציב חודשי/ }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets\?from=%2Fsettings$/);
  // A room tab has no back link above the band; ביטול leads where save leads.
  await expect(page.getByRole("link", { name: "ביטול" })).toBeVisible();
  await shot(page, "budgets-back-to-settings");
  await page.getByRole("link", { name: "ביטול" }).click();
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

test("shopping list is a room tab: no back link, בית goes home", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping\?from=%2F$/);
  await expect(page.locator("a.back")).toHaveCount(0);
  await page.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/inventory/shopping?from=%2Finventory");
  await expect(page.locator("a.back")).toHaveCount(0);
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
  await expect(fresh.getByRole("link", { name: "ביטול" })).toHaveAttribute("href", "/expenses");
});

test("an outside from falls back to the default", async ({ page }) => {
  await signIn(page);
  for (const bad of ["//evil.com", "https://x"]) {
    await page.goto(`/expenses/budgets?from=${encodeURIComponent(bad)}`);
    await expect(page.getByRole("link", { name: "ביטול" })).toHaveAttribute("href", "/expenses");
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
  await expect(page.locator("a.back")).toHaveCount(0);
});

test("kitchen ⋯ sheet links come back to the tab that opened it", async ({ page }) => {
  await signIn(page);
  for (const [path, tab] of [
    ["/inventory/shopping", "%2Finventory%2Fshopping"],
    ["/meals", "%2Fmeals"],
    ["/inventory", "%2Finventory"],
  ]) {
    await page.goto(path);
    await page.getByTestId("room-more").click();
    await expect(page.getByRole("link", { name: /^קבלות/ })).toHaveAttribute("href", new RegExp(`from=${tab}$`));
  }
  await page.goto("/inventory/shopping");
  await page.getByTestId("room-more").click();
  await page.getByRole("link", { name: /^מקומות קנייה/ }).click();
  await page.getByRole("link", { name: /^→/ }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping/);
});
