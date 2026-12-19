import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("all chores: one frame per group, 56px rows, 44px circles", async ({ page }) => {
  await signIn(page);
  const name = `ניגוב אבק ${uid()}`;
  await page.goto("/chores/all");
  await page.getByRole("link", { name: "+ מטלה" }).click();
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await page.getByRole("button", { name: "שמירה" }).click();

  const row = page.getByTestId("chore-row").filter({ hasText: name });
  await expect(row).toBeVisible();
  const box = await row.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(56);
  expect(box!.height).toBeLessThan(80);
  const circle = await row.getByRole("button").boundingBox();
  expect(Math.round(circle!.width)).toBe(44);
  expect(Math.round(circle!.height)).toBe(44);
  // The frame is on the group, not on each row.
  await expect(row).toHaveCSS("border-inline-start-width", "0px");
  await expect(row.locator("xpath=..")).not.toHaveCSS("border-top-width", "0px");
  const bar = await row.locator(".chore-bar").boundingBox();
  expect(Math.round(bar!.height)).toBe(3);
  await shot(page, "chores-all-dense");
});
