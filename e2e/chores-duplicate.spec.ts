import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chore: a name that already exists is refused, with a link to the existing chore", async ({ page }) => {
  await signIn(page);
  const name = `כלים ${uid()}`;
  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("chore-row").filter({ hasText: name })).toBeVisible();

  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill(`  ${name}  `);
  await page.getByRole("button", { name: "שמירה" }).click();
  const error = page.getByRole("alert").filter({ hasText: `${name} כבר במטלות` });
  await expect(error).toBeVisible();
  await shot(page, "chore-duplicate");

  await error.getByRole("link", { name: "לפתוח ←" }).click();
  await expect(page).toHaveURL(/\/chores\/[^/]+\/edit/);
  await expect(page.getByLabel("שם המטלה")).toHaveValue(name);

  await page.goto("/chores/all");
  await expect(page.getByTestId("chore-row").filter({ hasText: name })).toHaveCount(1);

  // Clean up: other specs count chores.
  await page.getByTestId("chore-row").filter({ hasText: name }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("chore-row").filter({ hasText: name })).toHaveCount(0);
});
