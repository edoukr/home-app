import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

// PRODUCT.md, Less text: no hint lines and no "(לא חובה)" in the kitchen forms (#1620).
test("item form has plain labels and no hint lines", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByText("עוד פרטים").click();
  await expect(page.getByText("איפה קונים", { exact: true })).toBeVisible();
  await expect(page.getByLabel("הערה", { exact: true })).toBeVisible();
  await expect(page.getByLabel("מחיר", { exact: true })).toBeVisible();
  await expect(page.getByText("לא חובה")).toHaveCount(0);
  await expect(page.getByText("פחות מ״צריך״")).toHaveCount(0);
  await shot(page, "kitchen-item-form-clean");
});

test("receipts empty state is the bold line only", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/receipts");
  await expect(page.getByText("קבלה שמצלמים במסך הבית")).toHaveCount(0);
});
