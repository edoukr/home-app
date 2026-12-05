import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("home: partner has no ניהול link", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "התנתקות" })).toBeVisible();
  await expect(page.getByRole("link", { name: /ניהול/ })).toHaveCount(0);
  await expect(page.getByTestId("admin-badge")).toHaveCount(0);
});

// A separate test, so the admin gets a fresh browser context (no partner session left over).
test("home: the admin has the ניהול link", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: /ניהול/ })).toBeVisible();
});

test("partner is kept out of every ניהול screen on the server, but keeps their own Gmail page", async ({ page }) => {
  await signIn(page, "partner@example.com");
  for (const path of [
    "/settings",
    "/settings/stores",
    "/settings/stores/new",
    "/settings/syncs",
    "/settings/audit",
    "/settings/learned",
    "/settings/shopping",
    "/settings/riseup",
    "/settings/monitoring",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "התנתקות" })).toBeVisible();
  }
  await page.goto("/settings/gmail");
  await expect(page).toHaveURL(/\/settings\/gmail$/);
  await expect(page.getByTestId("gmail-status")).toBeVisible();
});

test("signed out: ניהול sends to login", async ({ page }) => {
  await page.goto("/settings/stores");
  await expect(page).toHaveURL(/\/login$/);
});
