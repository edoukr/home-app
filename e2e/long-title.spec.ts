import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// e2e names end in a 13-16 digit uid. At the title's size that run alone can be wider than a
// phone, so project and meal pages scrolled sideways now and then (#1295, #1297, #1360, #1378).
const sideways = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a long unbroken project name wraps in the header", async ({ page }) => {
  await signIn(page);
  const name = `אמבטיה ${"8".repeat(24)}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a long unbroken meal name wraps in the header", async ({ page }) => {
  await signIn(page);
  const name = `ארוחה ${"8".repeat(24)}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
