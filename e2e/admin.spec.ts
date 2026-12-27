import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Both people are full partners: the second user sees and opens everything the first one does.
test("partner has ניהול and opens every screen under it", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /ניהול/ })).toBeVisible();
  for (const path of [
    "/settings",
    "/me",
    "/settings/stores",
    "/settings/stores/new",
    "/settings/syncs",
    "/settings/audit",
    "/settings/learned",
    "/settings/shopping",
    "/settings/riseup",
    "/settings/monitoring",
    "/settings/gmail",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
  }
});

test("the expenses screen has no connect-mail invitation", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill("חנות עם מייל");
  await page.getByLabel("שולחי חשבוניות במייל").fill("orders@partner-shop.com");
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.goto("/expenses");
  await expect(page.getByTestId("month-total")).toBeVisible();
  await expect(page.getByTestId("expenses-gmail-connect")).toHaveCount(0);
  await expect(page.getByText("חיבור המייל שלך")).toHaveCount(0);
});

test("signed out: ניהול sends to login", async ({ page }) => {
  await page.goto("/settings/stores");
  await expect(page).toHaveURL(/\/login$/);
});
