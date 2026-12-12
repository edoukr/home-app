import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("התנתקות: the session stays gone after background requests finish", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "התנתקות" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.waitForTimeout(1500);

  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session?.user ?? null).toBeNull();
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
});
