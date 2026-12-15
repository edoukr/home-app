import { expect, test, type Page } from "@playwright/test";
import { signIn, uid } from "./helpers";

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a 20-letter one-word name does not make the home screen scroll sideways", async ({ page }) => {
  // The partner user, so no other spec sees the renamed e2e user.
  await signIn(page, "partner@example.com");
  await page.goto("/settings");
  const mine = page.getByTestId("people").locator("form").filter({ has: page.locator('input[value="partner@example.com"]') });
  try {
    await mine.getByLabel("שם באפליקציה").fill("א".repeat(20));
    await mine.getByRole("button", { name: "שמירת שם" }).click();
    await expect(mine.getByRole("status")).toHaveText("נשמר");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("א".repeat(20));
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  } finally {
    await page.goto("/settings");
    await mine.getByLabel("שם באפליקציה").fill("Test");
    await mine.getByRole("button", { name: "שמירת שם" }).click();
    await expect(mine.getByRole("status")).toHaveText("נשמר");
  }
});

test("a very long one-word project name does not make the history tab scroll sideways", async ({ page }) => {
  await signIn(page);
  const name = `ם${uid()}`.padEnd(60, "ם");
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/]+$/);
  await page.goto("/settings/audit?tab=history");
  await expect(page.getByTestId("audit-list")).toContainText(name);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
