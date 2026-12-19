import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

for (const [url, error] of [
  ["/inventory/new", "צריך שם"],
  ["/meals/new", "צריך שם לארוחה"],
]) {
  test(`${url}: empty name shows our Hebrew error, not the browser bubble`, async ({ page }) => {
    await signIn(page);
    await page.goto(url);
    await expect(page.locator("form.expense-form")).toHaveAttribute("novalidate", "");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("alert").filter({ hasText: error }).first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(url));
  });
}

test("an error goes away once its field is edited", async ({ page }) => {
  await signIn(page);
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill("ארוחה");
  await page.getByLabel("תאריך").fill("31/02/2026");
  await page.getByLabel("שעה").fill("25:99");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("אין 31 בפברואר")).toBeVisible();
  await expect(page.getByText("אין שעה 25:99")).toBeVisible();
  await page.getByLabel("תאריך").fill("18/12/2026");
  await expect(page.getByText("אין 31 בפברואר")).toHaveCount(0);
  await expect(page.getByLabel("תאריך")).toHaveAttribute("aria-invalid", "false");
  // The other field keeps its error until it is edited.
  await expect(page.getByText("אין שעה 25:99")).toBeVisible();
  await page.getByLabel("שעה").fill("20:00");
  await expect(page.getByText("אין שעה 25:99")).toHaveCount(0);

  await page.goto("/inventory/new");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "צריך שם" }).first()).toBeVisible();
  const name = page.locator("input[name=name]");
  await name.fill("גבינה בולגרית");
  await expect(page.getByRole("alert").filter({ hasText: "צריך שם" })).toHaveCount(0);
  await expect(name).toHaveAttribute("aria-invalid", "false");
});
