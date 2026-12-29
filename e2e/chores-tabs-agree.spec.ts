import { expect, test, type Page } from "@playwright/test";
import { hydrateOnGoto, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

async function addChore(page: Page, name: string) {
  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.waitForURL(/\/chores\/all/);
}

test("chores: the two tabs agree right after a tick and after an undo", async ({ page }) => {
  await signIn(page);
  const name = `מטלה ${uid()}`;
  await addChore(page, name);
  await page.goto("/chores");
  // Let the tabs prefetch the other tab in full: that copy is what used to go stale.
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "כל המטלות", exact: true }).click();
  const row = page.getByTestId("chore-row").filter({ hasText: name });
  await expect(row).toHaveAttribute("data-done", "false");
  await row.getByRole("button", { name: /סימון כבוצע/ }).click();
  await expect(row).toHaveAttribute("data-done", "true");

  await page.getByRole("button", { name: "היום", exact: true }).click();
  const doneToday = page.getByTestId("day-log").filter({ hasText: name }).or(page.locator('.chore-card[data-done="true"]').filter({ hasText: name }));
  await expect(doneToday.first()).toBeVisible();

  // Undo from היום: the list shows it open again.
  await page.getByRole("button", { name: "בטל" }).or(page.getByTestId("day-log").filter({ hasText: name }).getByRole("button")).first().click();
  await page.getByRole("button", { name: "כל המטלות", exact: true }).click();
  await expect(page.getByTestId("chore-row").filter({ hasText: name })).toHaveAttribute("data-done", "false");
});
