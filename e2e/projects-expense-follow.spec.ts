import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("editing or deleting a project expense in משרד updates the project (#1497)", async ({ page }) => {
  await signIn(page);
  const name = `סלון ${uid()}`;
  const item = `צבע ${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const projectUrl = page.url();

  const buy = page.getByTestId("list-buy");
  const box = buy.getByRole("checkbox", { name: new RegExp(item) });
  await buy.getByLabel("פריט לקנייה").fill(item);
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("320");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await box.click();
  await page.getByTestId("paid-form").getByLabel("כמה שילמנו?").fill("300");
  await page.getByTestId("paid-form").getByRole("button", { name: "שמירה" }).click();
  await expect(box).toHaveAccessibleName(`${item} · ₪300`);

  // Edit the amount in משרד: the project follows.
  await page.goto("/expenses");
  await page.getByText(`פרויקט: ${name} · ${item}`).click();
  await page.getByLabel("סכום (₪)").fill("280");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?.*)?$/);
  await page.goto(projectUrl);
  await expect(box).toHaveAccessibleName(`${item} · ₪280`);
  await expect(page.getByTestId("budget-text")).toContainText("₪280");
  await shot(page, "project-after-expense-edit");

  // Delete it in משרד: the item is not paid any more.
  await page.goto("/expenses");
  await page.getByText(`פרויקט: ${name} · ${item}`).click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?.*)?$/);
  await page.goto(projectUrl);
  await expect(box).not.toBeChecked();
});
