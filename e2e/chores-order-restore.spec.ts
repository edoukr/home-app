import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chores: after deleting הזמנת סופר, the ⋯ sheet brings the order day back", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/all");
  await page.getByRole("link", { name: /הזמנת סופר/ }).first().click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores\/all/);
  await expect(page.getByText("הזמנת סופר")).toHaveCount(0);

  await page.getByTestId("room-more").click();
  // Same look as the other sheet rows: full width, no grey browser button.
  const row = page.getByTestId("restore-order");
  const box = await row.boundingBox();
  const sheetBox = await page.locator(".sheet-group").first().boundingBox();
  expect(box!.width).toBeGreaterThan(sheetBox!.width - 40);
  await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(row).toHaveCSS("border-top-width", "0px");
  await shot(page, "restore-order-day");
  await page.getByTestId("restore-order").click();
  // The row leaves the sheet once the chore is back.
  await expect(page.getByTestId("restore-order")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: /הזמנת סופר/ }).first()).toBeVisible();
});
