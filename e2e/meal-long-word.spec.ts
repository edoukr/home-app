import { expect, test } from "@playwright/test";
import { openAdd, signIn, uid } from "./helpers";

test("a long unbroken ingredient does not make the meal page scroll sideways", async ({ page }) => {
  await signIn(page);
  const name = `ארוחה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);

  const long = "ך".repeat(200);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("מנה");
  await page.getByLabel(/מרכיבים/).fill(long);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name: "מנה" })).toBeVisible();

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // The page may be scrolled past the dish list (the add form stays open below it). Scroll to the
  // button first, so this checks the sideways position: the long word must not push it off screen.
  const remove = page.getByRole("button", { name: /הסרת המנה/ });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport({ ratio: 1 });

  await page.goto("/inventory/shopping");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("an ingredient's amount and name stay on one line", async ({ page }) => {
  await signIn(page);
  const name = `ארוחה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("12/12/2036");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);

  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("עוגת שוקולד");
  await page.getByLabel(/מרכיבים/).fill("קמח, סוכר, שוקולד Milka מריר 2, חמאה, ביצים 4");
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  const parts = page.getByTestId("ingredient-part");
  await expect(parts).toHaveCount(5);
  // Each ingredient is one box: it moves to the next line whole.
  for (const part of await parts.all()) {
    expect(await part.evaluate((el) => el.getClientRects().length)).toBe(1);
  }
});
