import { expect, test, type Page } from "@playwright/test";
import { pickCategory, shot, signIn } from "./helpers";

const thisWeek = (page: Page) => page.getByTestId("measure-week").first();
const surprises = async (page: Page) => {
  await page.goto("/settings/monitoring");
  return Number(await thisWeek(page).getByTestId("measure-surprises").locator("strong").innerText());
};

test("ניטור shows the 4 measures per week, fed by real use", async ({ page }) => {
  await signIn(page);
  const before = await surprises(page);

  // 2 + 3: a typed expense, with the time from opening the screen to saving.
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("32");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // 4: "נגמר" on an item that was in stock, so it was not on the list.
  const name = `קפה ${Date.now()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("3");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
  await page.getByRole("button", { name: `נגמר: ${name}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `נגמר: ${name}`, exact: true })).toHaveText("ברשימה ✓");

  expect(await surprises(page)).toBeGreaterThan(before);

  const week = thisWeek(page);
  await expect(week).toContainText("שבוע מ-");
  await expect(week.getByTestId("measure-opens")).toContainText("e2e");
  await expect(week.getByTestId("measure-typed")).toContainText("מתוך");
  await expect(week.getByTestId("measure-time")).not.toContainText("0 הוספות");
  await expect(week.getByTestId("measure-time").locator("strong")).toContainText("שנ׳");
  await page.getByRole("heading", { name: "ארבעת המדדים" }).scrollIntoViewIfNeeded();
  await shot(page, "monitoring-measures");
});
