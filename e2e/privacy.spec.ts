import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("privacy page lists every kind of data that leaves the phone", async ({ page }) => {
  await signIn(page);
  await page.goto("/privacy");
  const main = page.getByRole("main");
  await expect(main).toContainText("צילומי קבלות");
  await expect(main).toContainText("צילומי פרויקטים");
  await expect(main).toContainText("התראות");
  await expect(main).toContainText("Gemini");
});
