import { expect, test } from "@playwright/test";
import { openAdd, pickCategory, shot, signIn } from "./helpers";

test("קניתי also takes a meal's line off the shopping list", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const eggs = `ביצים ${id}`;

  // The pantry has it, so the meal does not need it until someone ticks it.
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(eggs);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" }).check();
  await pickCategory(page, "מוצרי חלב וביצים");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("20");
  await page.getByRole("button", { name: "שמירה" }).click();

  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(`ארוחת שישי ${id}`);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("שקשוקה");
  await page.getByLabel(/מרכיבים/).fill(eggs);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name: "שקשוקה" })).toBeVisible();
  await page.getByRole("checkbox", { name: eggs, exact: true }).check();
  await page.getByRole("button", { name: "הוספה לרשימה (1)" }).click();
  await expect(page.getByRole("link", { name: "ברשימה (1) ←" })).toBeVisible();
  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: eggs })).toBeVisible();

  // קניתי lists it, ticked.
  await page.goto("/inventory?mode=bought");
  const list = page.getByTestId("bought-list");
  await expect(list.getByRole("checkbox", { name: `קניתי: ${eggs}`, exact: true })).toBeChecked();
  for (const box of await list.getByRole("checkbox").all()) if (!(await box.getAttribute("aria-label"))?.includes(eggs)) await box.uncheck();
  await shot(page, "kitchen-bought-meal-line");
  await page.getByRole("button", { name: /^עדכון המלאי/ }).click();
  await expect(page.getByTestId("bought-toast")).toBeVisible();

  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: eggs })).toHaveCount(0);
});
