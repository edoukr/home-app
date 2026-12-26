import { expect, test } from "@playwright/test";
import { shot, signIn, openAdd } from "./helpers";

test("a meal ingredient already typed on the list joins that line", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const thing = `שוקולד מריר ${id}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(thing);
  await box.press("Enter");
  await expect(page.getByRole("checkbox", { name: thing })).toBeVisible();

  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(`עוגה ${id}`);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("עוגת שוקולד");
  await page.getByLabel(/מרכיבים/).fill(`${thing} 200 גרם`);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name: "עוגת שוקולד" })).toBeVisible();
  await page.getByRole("button", { name: /הוספה לרשימה/ }).click();

  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: new RegExp(thing) })).toHaveCount(1);
  await shot(page, "shopping-typed-line-joined");
});
