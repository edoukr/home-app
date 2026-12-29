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

async function removeChore(page: Page, name: string) {
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: name }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
}

test("chores list: the toast never covers the next row to tick", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 375, height: 420 });
  const names = [1, 2, 3, 4].map((i) => `מטלה ${i} ${uid()}`);
  for (const n of names) await addChore(page, n);
  await page.goto("/chores/all");
  const first = page.getByTestId("chore-row").filter({ hasText: names[0] });
  await first.scrollIntoViewIfNeeded();
  await first.getByRole("button", { name: /סימון כבוצע/ }).click();
  const toast = page.getByRole("status");
  await expect(toast).toContainText("✓");
  // The next undone row is scrolled above the toast on its own.
  const next = page.locator('.chore-row[data-done="false"]').first();
  await expect
    .poll(async () => {
      const r = await next.boundingBox();
      const t = await toast.boundingBox();
      return r!.y + r!.height <= t!.y;
    })
    .toBe(true);
  for (const n of names) await removeChore(page, n);
});
