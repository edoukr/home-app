import { expect, test, type Page } from "@playwright/test";
import { openAdd, shot, signIn, uid } from "./helpers";

async function newMeal(page: Page, name: string) {
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function addDish(page: Page, name: string, ingredients: string) {
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill(name);
  await page.getByLabel(/מרכיבים/).fill(ingredients);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
}

test("a dish opens for editing in place and saves", async ({ page }) => {
  await signIn(page);
  const meal = `ארוחה ${uid()}`;
  await newMeal(page, meal);
  await addDish(page, "שקשוקה", "ביצים\nעגבניות");

  const dishes = page.getByTestId("dishes");
  await dishes.getByRole("button", { name: "שקשוקה", exact: true }).click();
  const form = page.getByRole("form", { name: "עריכת המנה שקשוקה" });
  await expect(form.getByLabel("שם המנה")).toHaveValue("שקשוקה");
  await expect(form.getByLabel("מרכיבים")).toHaveValue("ביצים\nעגבניות");

  // Cancel changes nothing.
  await form.getByRole("button", { name: "ביטול" }).click();
  await expect(form).toHaveCount(0);

  await dishes.getByRole("button", { name: "ביצים · עגבניות" }).click();
  await form.getByLabel("שם המנה").fill("שקשוקה חריפה");
  await form.getByLabel("מרכיבים").fill("6 ביצים, פלפל חריף");
  await form.getByRole("button", { name: "שמירה" }).click();
  await expect(dishes.getByRole("heading", { name: "שקשוקה חריפה" })).toBeVisible();
  await expect(dishes).toContainText("6 ביצים · פלפל חריף");
  await expect(page.getByRole("checkbox", { name: "פלפל חריף", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "עגבניות", exact: true })).toHaveCount(0);

  // An empty name is refused and the form stays.
  await dishes.getByRole("button", { name: "שקשוקה חריפה", exact: true }).click();
  await form.getByLabel("שם המנה").fill("  ");
  await form.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert")).toBeVisible();

  await form.getByRole("button", { name: "ביטול" }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page.getByTestId("meal-delete-toast")).toBeVisible();
});

test("removing a dish shows a toast with ביטול that puts it back", async ({ page }) => {
  await signIn(page);
  const meal = `ארוחה ${uid()}`;
  await newMeal(page, meal);
  await addDish(page, "אורז", "אורז, מים");
  await addDish(page, "סלט", "מלפפון");
  await page.getByRole("button", { name: /^הוספה לרשימה \(3\)/ }).click();
  await expect(page.getByRole("link", { name: "ברשימה (3) ←" })).toBeVisible();

  const dishes = page.getByTestId("dishes");
  await page.getByRole("button", { name: "הסרת המנה אורז" }).click();
  const toast = page.getByTestId("dish-toast");
  await expect(toast).toContainText("הוסרה: אורז");
  await expect(dishes.getByRole("heading", { name: "אורז" })).toHaveCount(0);
  await shot(page, "dish-removed-toast");

  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(toast).toHaveCount(0);
  // Back in its place (first).
  await expect(dishes.getByRole("heading").first()).toHaveText("אורז");
  // Its shopping lines come back with it.
  await expect(page.getByRole("link", { name: "ברשימה (3) ←" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "מלפפון", exact: true })).toBeChecked();

  // Without undo the toast closes by itself.
  await page.getByRole("button", { name: "הסרת המנה סלט" }).click();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCount(0, { timeout: 15_000 });
  await expect(dishes.getByRole("heading", { name: "סלט" })).toHaveCount(0);

  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page.getByTestId("meal-delete-toast")).toBeVisible();
});

test("deleting a meal needs no question; the list shows ביטול and it comes back", async ({ page }) => {
  await signIn(page);
  const meal = `ארוחה ${uid()}`;
  await newMeal(page, meal);
  await addDish(page, "פסטה", "פסטה, רוטב");

  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals\?undo=/);
  const toast = page.getByTestId("meal-delete-toast");
  await expect(toast).toContainText(`נמחקה: ${meal}`);
  await expect(page.getByRole("link", { name: new RegExp(meal) })).toHaveCount(0);

  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(toast).toHaveCount(0);
  await expect(page).not.toHaveURL(/undo=/);
  const row = page.getByRole("link", { name: new RegExp(meal) });
  await expect(row).toBeVisible();
  await shot(page, "meal-restored");

  // The dishes came back with it.
  await row.click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name: "פסטה" })).toBeVisible();

  // Delete for good: the toast goes away by itself.
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page.getByTestId("meal-delete-toast")).toBeVisible();
  await expect(page.getByTestId("meal-delete-toast")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: new RegExp(meal) })).toHaveCount(0);
});
