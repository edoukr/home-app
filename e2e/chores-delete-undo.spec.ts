import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chores: delete is one tap with 'בטל', and undo brings the chore back", async ({ page }) => {
  await signIn(page);
  const name = `ניקוי תנור ${uid()}`;
  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all/);

  const row = page.getByTestId("chore-row").filter({ hasText: name });
  await row.getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await expect(page).toHaveURL(/\/chores\/all/);
  const toast = page.getByTestId("deleted-toast");
  await expect(toast).toContainText(`${name} נמחקה`);
  await expect(row).toHaveCount(0);
  await shot(page, "chore-deleted-undo");

  await toast.getByRole("button", { name: "בטל" }).click();
  await expect(row).toHaveCount(1);
  await expect(page.getByTestId("deleted-toast")).toHaveCount(0);

  // Clean up so other specs see the usual list.
  await row.getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await expect(row).toHaveCount(0);
});
