import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("cancel links and delete buttons are at least 44px wide and tall", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  const cancel = page.getByRole("link", { name: "ביטול" });
  const box = (await cancel.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  await page.getByLabel("שם הפרויקט").fill(`יעד ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  await page.getByRole("textbox").first().fill("משימה");
  await page.getByRole("button", { name: /הוספה|שמירה/ }).first().click();
  const del = page.getByRole("button", { name: /^מחיקה/ }).first();
  await expect(del).toBeVisible();
  const d = (await del.boundingBox())!;
  expect(d.width).toBeGreaterThanOrEqual(44);
  expect(d.height).toBeGreaterThanOrEqual(44);
});
