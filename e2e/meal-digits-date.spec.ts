import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("a meal date typed as digits only (iPhone keypad)", async ({ page }) => {
  await signIn(page);
  await page.goto("/meals/new");
  const name = `ארוחה ${uid()}`;
  await page.getByLabel("שם הארוחה").fill(name);
  const date = page.getByLabel("תאריך", { exact: true });
  await expect(date).toHaveAttribute("inputmode", "decimal");
  await date.fill("11122036");
  await page.getByLabel("שעה").fill("1930");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await expect(page.getByText(/11\/12\/2036 · 19:30/)).toBeVisible();
});
