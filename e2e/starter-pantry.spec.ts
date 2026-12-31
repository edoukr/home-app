import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test.afterEach(async ({ page }) => {
  // Other specs expect a pantry with nothing missing: remove what we added.
  for (const name of ["חלב", "ביצים", "נייר טואלט", "קפה"]) {
    await page.goto("/inventory");
    const link = page.getByRole("link", { name, exact: true }).first();
    if ((await link.count()) === 0) continue;
    await link.click();
    await page.getByRole("button", { name: "מחיקת פריט" }).click();
    await expect(page.getByTestId("delete-toast")).toBeVisible();
    await expect(page).toHaveURL(/\/inventory(\?|$)/);
  }
});

test("pick starter basics: nothing ticked, add the ticked, they show in the pantry and on the shopping list", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/starter");
  await expect(page.getByRole("heading", { name: "התחילו עם מוצרי בסיס" })).toBeVisible();
  await expect(page.locator(".room-header p")).toHaveCount(0);

  // Nothing is pre-ticked, so the button is off.
  await expect(page.locator(".starter-item input:checked")).toHaveCount(0);
  const add = page.locator(".starter-bar .button");
  await expect(add).toBeDisabled();
  await expect(add).toHaveText("בחרו פריטים");

  await page.getByLabel("חלב", { exact: true }).check();
  await page.getByLabel("ביצים", { exact: true }).check();
  await page.getByLabel("נייר טואלט", { exact: true }).check();
  await expect(add).toHaveText("הוספת 3 פריטים");
  // Picked items are "יש לנו" by default; one tap marks eggs as missing.
  const eggsState = page.getByRole("button", { name: "ביצים: יש לנו" });
  await expect(eggsState).toBeVisible();
  await eggsState.click();
  await expect(page.getByRole("button", { name: "ביצים: חסר" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "חלב: יש לנו" })).toHaveAttribute("aria-pressed", "false");
  // The add button stays visible above the bottom nav, not hidden behind it.
  const box = await add.boundingBox();
  const nav = await page.locator(".bottom-nav").boundingBox();
  expect(box && nav && box.y + box.height <= nav.y + 1).toBe(true);
  const covered = await page.evaluate(() => {
    const b = document.querySelector(".starter-bar .button")!.getBoundingClientRect();
    return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(".starter-bar") === null;
  });
  expect(covered).toBe(false);
  await shot(page, "starter-pantry");
  await add.click();

  await expect(page.getByTestId("starter-done")).toContainText("נוספו 3 פריטים");
  // The note shows once: a reload drops it from the URL and the page.
  await expect(page).toHaveURL(/\/inventory$/);
  await page.reload();
  await expect(page.getByTestId("starter-done")).toHaveCount(0);
  for (const name of ["חלב", "ביצים", "נייר טואלט"]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  // Not counted: rows show a state, never a bare amount.
  await expect(page.getByRole("listitem").filter({ hasText: "נייר טואלט" }).first()).toContainText("יש");
  await expect(page.getByRole("listitem").filter({ hasText: "ביצים" }).first()).toContainText("נגמר");

  // Again: what is already in shows ticked, locked, "במלאי"; the button counts only new ones.
  await page.goto("/inventory/starter");
  const milk = page.getByLabel("חלב", { exact: true });
  await expect(milk).toBeChecked();
  await expect(milk).toBeDisabled();
  const milkRow = page.locator(".starter-row").filter({ has: milk });
  await expect(milkRow.locator(".starter-in-pantry")).toHaveText("במלאי");
  await expect(milkRow.getByRole("button")).toHaveCount(0);
  await expect(page.locator(".starter-bar .button")).toBeDisabled();
  await page.getByLabel("קפה", { exact: true }).check();
  await expect(page.locator(".starter-bar .button")).toHaveText("הוספת פריט אחד");
  await shot(page, "starter-in-pantry");
  await page.locator(".starter-bar .button").click();
  await expect(page.getByTestId("starter-done")).toContainText("נוסף פריט אחד");
  await expect(page.getByTestId("starter-done")).not.toContainText("כבר במלאי");

  // Only the missing one is on the shopping list and in the kitchen tile.
  await page.goto("/inventory/shopping");
  await expect(page.getByText("ביצים").first()).toBeVisible();
  await expect(page.getByText("נייר טואלט")).toHaveCount(0);
  await expect(page.getByText("חלב", { exact: true })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText(/חסר:.*ביצים/).first()).toBeVisible();
});

test("a double tap on the add button adds once and the note says so", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/starter");
  await page.getByLabel("חלב", { exact: true }).check();
  await page.getByLabel("קפה", { exact: true }).check();
  await page.locator(".starter-bar .button").dblclick();
  await expect(page.getByTestId("starter-done")).toContainText("נוספו 2 פריטים");
});
