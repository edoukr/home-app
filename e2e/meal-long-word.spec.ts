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
  await expect.poll(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: /הסרת המנה/ })).toBeInViewport();

  await page.goto("/inventory/shopping");
  await expect.poll(overflow).toBeLessThanOrEqual(0);
});
