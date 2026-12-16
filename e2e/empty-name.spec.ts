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
