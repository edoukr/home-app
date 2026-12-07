import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("month arrows react at once while the next month loads", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await expect(page.getByTestId("month-total")).toBeVisible();

  // Slow the server answer for the month page by a second.
  await page.route(/\/expenses\?month=/, async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });

  const prev = page.getByRole("link", { name: /חודש קודם/ });
  await prev.click();
  // Within 100ms the tapped arrow is dimmed or the loading band shows (before the 1s answer).
  await expect(page.locator("a:has(> .link-pending), [data-testid=expenses-loading]").first()).toBeAttached({ timeout: 100 });
  await expect(page).toHaveURL(/month=/);
  await expect(page.getByTestId("expenses-loading")).toHaveCount(0);
  await expect(page.getByTestId("month-total")).toBeVisible();
});
