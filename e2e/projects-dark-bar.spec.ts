import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("dark mode: the project budget bar fill differs from the page background", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`בר כהה ${Date.now() % 100000}`);
  await page.getByLabel("תקציב (₪, לא חובה)").fill("5000");
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  const costs = page.getByTestId("costs");
  await costs.getByLabel("תיאור העלות").fill("צבע");
  await costs.getByLabel("סכום (₪)").fill("1500");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.getByText("צבע · ₪1,500")).toBeVisible();

  await page.emulateMedia({ colorScheme: "dark" });
  const colors = await page.locator(".proj-bar-ink").evaluate((bar) => ({
    fill: getComputedStyle(bar.firstElementChild as Element).backgroundColor,
    page: getComputedStyle(document.body).backgroundColor,
  }));
  expect(colors.fill).not.toBe(colors.page);
  expect(colors.fill).toBe("rgb(255, 248, 236)");
});
