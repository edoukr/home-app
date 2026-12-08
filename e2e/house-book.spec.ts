import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("house book: warranty and technician in one view, upkeep becomes a chore", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores");
  await page.getByRole("button", { name: "ספר הבית", exact: true }).click();
  await expect(page).toHaveURL(/\/house-book\?from=%2F$/);
  await expect(page.getByText("הספר ריק")).toBeVisible();

  await page.getByRole("link", { name: "+ פריט חדש" }).click();
  await page.getByLabel("מה זה").fill("מדיח כלים");
  await page.getByLabel("איפה בבית (לא חובה)").fill("מטבח");
  await page.getByLabel("תאריך קנייה (לא חובה)").fill("3.12.2033");
  await page.getByLabel("אחריות עד (לא חובה)").fill("שנתיים");
  await page.getByLabel("טכנאי (לא חובה)", { exact: true }).fill("אבי");
  await page.getByLabel("טלפון של הטכנאי (לא חובה)").fill("+972 50 123 4567");
  await page.getByLabel("מה עושים").fill("ניקוי פילטר");
  await page.getByLabel("כל כמה חודשים").fill("3");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/house-book$/);

  await page.getByRole("link", { name: "+ פריט חדש" }).click();
  await page.getByLabel("מה זה").fill("תנור ישן");
  await page.getByLabel("אחריות עד (לא חובה)").fill("01/01/2020");
  await page.getByRole("button", { name: "שמירה" }).click();

  const dishwasher = page.getByTestId("book-row").filter({ hasText: "מדיח כלים" });
  await expect(dishwasher.getByTestId("book-warranty")).toHaveText("באחריות עד 03/12/2035");
  await expect(dishwasher.getByRole("link", { name: /התקשרות לטכנאי/ })).toHaveAttribute("href", "tel:0501234567");
  await expect(dishwasher).toContainText("ניקוי פילטר כל 3 חודשים");
  await expect(page.getByTestId("book-row").filter({ hasText: "תנור ישן" })).toContainText("האחריות נגמרה ב-01/01/2020");
  await shot(page, "house-book");

  // The upkeep is a chore in שירות.
  await page.goto("/chores/all");
  await expect(page.getByTestId("chore-row").filter({ hasText: "ניקוי פילטר - מדיח כלים" })).toBeVisible();

  // Edit: a bad phone is refused, a good one is kept.
  await page.goto("/house-book");
  await dishwasher.getByRole("link").first().click();
  await expect(page.getByLabel("אחריות עד (לא חובה)")).toHaveValue("03/12/2035");
  await page.getByLabel("טלפון של הטכנאי (לא חובה)").fill("12");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר טלפון ישראלי");
  await page.getByLabel("טלפון של הטכנאי (לא חובה)").fill("050 987 6543");
  await page.getByLabel("כל כמה חודשים").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/house-book$/);
  await expect(dishwasher.getByRole("link", { name: /התקשרות לטכנאי/ })).toHaveAttribute("href", "tel:0509876543");
  await page.goto("/chores/all");
  await expect(page.getByTestId("chore-row").filter({ hasText: "ניקוי פילטר - מדיח כלים" })).toHaveCount(0);

  // Delete.
  for (const name of ["מדיח כלים", "תנור ישן"]) {
    await page.goto("/house-book");
    await page.getByTestId("book-row").filter({ hasText: name }).getByRole("link").first().click();
    await page.getByRole("button", { name: "מחיקת פריט" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(page).toHaveURL(/\/house-book$/);
  }
  await expect(page.getByText("הספר ריק")).toBeVisible();
});
