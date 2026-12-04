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
