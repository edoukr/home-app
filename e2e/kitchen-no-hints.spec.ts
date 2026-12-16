import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("count and bought views start with the list, no hint paragraph", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory?mode=count");
  await expect(page.getByTestId("count-list")).toBeVisible();
  await expect(page.getByTestId("count-list").locator(".field-hint")).toHaveCount(0);
  await expect(page.getByText("Enter עובר")).toHaveCount(0);
  await page.goto("/inventory?mode=bought");
  await expect(page.getByTestId("bought-list")).toBeVisible();
  await expect(page.getByTestId("bought-list").locator(".field-hint")).toHaveCount(0);
});
