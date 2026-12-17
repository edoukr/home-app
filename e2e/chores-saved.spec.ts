import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chore: after save the list shows the row and says it was saved", async ({ page }) => {
  await signIn(page);
  const name = `השקיית עציצים ${uid()}`;
  await page.goto("/chores/all");
  await page.getByRole("link", { name: "+ מטלה" }).click();
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await page.getByRole("button", { name: "שמירה" }).click();

  const row = page.getByTestId("chore-row").filter({ hasText: name });
  await expect(page.getByRole("status")).toContainText(`${name} נשמרה`);
  await expect(row).toBeInViewport();
  await expect(row).toHaveAttribute("data-saved", "true");
  await shot(page, "chores-saved");
  // The address is clean again, so a refresh does not repeat the toast.
  await expect(page).toHaveURL(/\/chores\/all$/);

  // Edit: rename, and the toast names the new name.
  await row.getByRole("link").click();
  const renamed = `${name} ב`;
  await page.getByLabel("שם המטלה").fill(renamed);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("status")).toContainText(`${renamed} נשמרה`);
  await expect(page.getByTestId("chore-row").filter({ hasText: renamed })).toBeInViewport();

  await page.getByRole("button", { name: "סגירה" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);

  // Clean up: other specs count chores.
  await page.getByTestId("chore-row").filter({ hasText: renamed }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("chore-row").filter({ hasText: renamed })).toHaveCount(0);
});

test("chore: saved from today's empty state, the toast shows on today", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/new?from=%2Fchores");
  const name = `מטלה ${uid()}`;
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  await expect(page.getByRole("status")).toContainText(`${name} נשמרה`);
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: name }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
});
