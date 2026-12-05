import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("add, edit and delete an expense: three events and the full list", async ({ page }, testInfo) => {
  await signIn(page);
  const note = `חשמל-${testInfo.retry}-${Date.now() % 100000}`;

  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("240");
  await page.getByRole("radio", { name: "חשבונות" }).check();
  await page.getByLabel("הערה (לא חובה)").fill(note);
  await page.getByLabel("תאריך", { exact: true }).fill("2019-04-02");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // The full list has it, however old, and opens it. Save returns to the list.
  await page.goto("/settings");
  await page.getByRole("link", { name: "פעולות" }).click();
  await page.getByRole("link", { name: "כל ההוצאות" }).click();
  await page.getByLabel("חיפוש").fill(note);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page.getByTestId("all-row")).toHaveCount(1);
  await expect(page.getByTestId("all-row")).toContainText("02/04/2019");
  await expect(page.getByTestId("all-total")).toContainText("₪240");
  await page.getByTestId("all-row").click();
  await page.getByLabel("סכום (₪)").fill("204");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/audit\?tab=all/);
  await expect(page.getByTestId("all-total")).toContainText("₪204");

  // Delete from the list, too.
  await page.getByTestId("all-row").click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/audit\?tab=all/);
  await expect(page.getByTestId("all-row")).toHaveCount(0);

  await page.getByRole("link", { name: "היסטוריה" }).click();
  await page.getByLabel("חיפוש").fill(note);
  await page.getByRole("button", { name: "סינון" }).click();
  const rows = page.getByTestId("audit-row");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "היום" })).toBeVisible();
  await expect(rows.nth(0)).toContainText("מחק");
  await expect(rows.nth(1)).toContainText("סכום: ₪240 ← ₪204");
  await expect(rows.nth(2)).toContainText("הוסיף");
  await expect(rows.nth(2)).toContainText("Test");
  await shot(page, "audit-history");
});

test("the audit view is only in ניהול, not on the expenses screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await expect(page.getByRole("link", { name: "פעולות" })).toHaveCount(0);
});
