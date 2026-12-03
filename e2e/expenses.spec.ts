import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("add an expense and see the confirmation", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByLabel("סכום (₪)").fill("45.90");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("חלב ולחם");
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await expect(page.getByRole("status")).toHaveText("ההוצאה נשמרה");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("");
});

test("shows an error for a bad amount and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByLabel("סכום (₪)").fill("1.234");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await expect(page.locator(".field-error")).toContainText("עד שתי ספרות");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("1.234");
});
