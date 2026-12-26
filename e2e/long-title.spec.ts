import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("a project named with one very long word does not scroll the page sideways", async ({ page }) => {
  await signIn(page);
  const name = `${"ך".repeat(50)}${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
