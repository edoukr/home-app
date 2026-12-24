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

const rowIds = (page: Page) =>
  page.getByTestId("chore-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-chore-id")));

test("chores: a tick after the other phone added a chore keeps the toast and the row's place", async ({ page, browser }) => {
  await signIn(page);
  const name = `מטלה א ${uid()}`;
  const added = `מטלה ב ${uid()}`;
  await addChore(page, name);
  const row = page.getByTestId("chore-row").filter({ hasText: name });
  await expect(row).toHaveAttribute("data-done", "false");
  const before = await rowIds(page);

  // The partner adds a chore from another phone.
  const other = await browser.newContext({ baseURL: "http://localhost:3100" });
  const p2 = await other.newPage();
  await signIn(p2, "partner@example.com");
  await addChore(p2, added);

  await row.getByRole("button", { name: /סימון כבוצע/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "✓" }).getByRole("button", { name: "בטל" })).toBeVisible();
  await expect(row).toHaveAttribute("data-done", "true");
  // Same rows in the same order (a new one goes at the end of its group).
  const after = (await rowIds(page)).filter((id) => before.includes(id));
  expect(after).toEqual(before);

  // Clean up: other specs count chores.
  await removeChore(page, name);
  await removeChore(p2, added);
  await other.close();
});
