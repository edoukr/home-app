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
    await page.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(page).toHaveURL(/\/inventory$/);
  }
});

test("pick starter basics: nothing ticked, add the ticked, they show in the pantry and on the shopping list", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/starter");
  await expect(page.getByRole("heading", { name: "התחילו עם מוצרי בסיס" })).toBeVisible();

  // Nothing is pre-ticked, so the button is off.
  await expect(page.locator(".starter-item input:checked")).toHaveCount(0);
  const add = page.locator(".starter-bar .button");
  await expect(add).toBeDisabled();
  await expect(add).toHaveText("בחרו פריטים");

  await page.getByLabel("חלב", { exact: true }).check();
  await page.getByLabel("ביצים", { exact: true }).check();
  await page.getByLabel("נייר טואלט", { exact: true }).check();
  await expect(add).toHaveText("הוספת 3 פריטים");
  await shot(page, "starter-pantry");
  await add.click();

  await expect(page).toHaveURL(/\/inventory\?starter=/);
  await expect(page.getByTestId("starter-done")).toContainText("נוספו 3 פריטים");
  for (const name of ["חלב", "ביצים", "נייר טואלט"]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }

  // Again: the same names are skipped, new ones are added.
  await page.goto("/inventory/starter");
  await page.getByLabel("חלב", { exact: true }).check();
  await page.getByLabel("קפה", { exact: true }).check();
  await page.locator(".starter-bar .button").click();
  await expect(page.getByTestId("starter-done")).toContainText("נוסף פריט אחד (1 כבר במלאי)");

  // They are empty, so they are on the shopping list.
  await page.goto("/inventory/shopping");
  await expect(page.getByText("נייר טואלט").first()).toBeVisible();
});
