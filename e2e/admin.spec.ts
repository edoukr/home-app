import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("home: partner has no ניהול link, the admin does", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "התנתקות" })).toBeVisible();
  await expect(page.getByRole("link", { name: /ניהול/ })).toHaveCount(0);
  await expect(page.getByTestId("admin-badge")).toHaveCount(0);

  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: /ניהול/ })).toBeVisible();
});
