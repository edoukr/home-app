import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("tap a cost to edit it in place; a bought line edits the item", async ({ page }) => {
  await signIn(page);
  const name = `עלות ${Date.now() % 100000}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByLabel("תקציב", { exact: true }).fill("5000");
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();

  const costs = page.getByTestId("costs");
  await costs.getByLabel("תיאור העלות").fill("ארונות");
  await costs.getByLabel("סכום (₪)").fill("3200");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.getByText("ארונות · ₪3,200")).toBeVisible();

  // ביטול changes nothing.
  await costs.getByRole("button", { name: "עריכה: ארונות · ₪3,200" }).click();
  await costs.getByTestId("cost-edit").getByLabel("תיאור העלות").fill("אחר");
  await costs.getByRole("button", { name: "ביטול" }).click();
  await expect(costs.getByText("ארונות · ₪3,200")).toBeVisible();

  // A bad amount keeps the form open with an error.
  await costs.getByRole("button", { name: "עריכה: ארונות · ₪3,200" }).click();
  await costs.getByTestId("cost-edit").getByLabel("סכום (₪)").fill("abc");
  await costs.getByRole("button", { name: "שמירה" }).click();
  await expect(costs.locator(".field-error")).toContainText("הסכום");
  await shot(page, "project-cost-edit");

  // Save: the line and the money line follow.
  await costs.getByTestId("cost-edit").getByLabel("תיאור העלות").fill("ארונות מטבח");
  await costs.getByTestId("cost-edit").getByLabel("סכום (₪)").fill("3,500.50");
  await costs.getByRole("button", { name: "שמירה" }).click();
  await expect(costs.getByText("ארונות מטבח · ₪3,500.50")).toBeVisible();
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪3,500.50 מתוך ₪5,000");

  // A bought line from the list opens the item's own edit.
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("מדף");
  await buy.getByLabel("מחיר", { exact: true }).fill("180");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await buy.getByRole("checkbox", { name: /מדף/ }).click();
  await buy.getByRole("button", { name: "רק לסמן" }).click();
  const bought = page.getByTestId("bought-cost");
  await expect(bought).toContainText("מדף · ₪180");
  await bought.getByRole("button", { name: /עריכה: מדף/ }).click();
  await bought.getByLabel("מחיר", { exact: true }).fill("200");
  await bought.getByRole("button", { name: "שמירה" }).click();
  await expect(bought).toContainText("מדף · ₪200");
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪3,700.50 מתוך ₪5,000");
});
