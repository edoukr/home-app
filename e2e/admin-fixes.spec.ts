import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

const row = (page: Page, name: string) => page.getByRole("link", { name }).first();

async function addStore(page: Page, name: string) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("radio", { name: "חנות" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function deleteStore(page: Page, name: string) {
  await page.goto("/settings/stores");
  const link = row(page, name);
  if ((await link.count()) === 0) return;
  await link.click();
  await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

test("stores: extra spaces in a name are the same store, and a stale form is refused", async ({ page: a }) => {
  const b = await a.context().newPage();
  await signIn(a);
  const id = Date.now();
  const name = `שופרסל דיל ${id}`;
  const renamed = `${name} שיווק`;
  try {
    await addStore(a, name);

    // The same name with extra spaces is a duplicate.
    await a.goto("/settings/stores/new");
    await a.getByLabel("שם", { exact: true }).fill(`  שופרסל  דיל ${id} `);
    await a.getByRole("radio", { name: "חנות" }).check();
    await a.getByRole("button", { name: "שמירה" }).click();
    await expect(a.getByText("כבר יש מקום קנייה בשם הזה")).toBeVisible();

    // Two phones open the same store. The first renames it.
    await a.goto("/settings/stores");
    await row(a, name).click();
    await expect(a.getByRole("heading", { name: "עריכת מקום קנייה" })).toBeVisible();
    await b.goto(a.url());
    await a.getByLabel("שם", { exact: true }).fill(renamed);
    await a.getByRole("button", { name: "שמירה" }).click();
    await expect(a).toHaveURL(/\/settings\/stores$/);

    // The second saves the old form: refused, and it shows the new name.
    await b.getByRole("checkbox", { name: "קפה ותה" }).check();
    await b.getByRole("button", { name: "שמירה" }).click();
    await expect(b.locator(".field-error")).toContainText("מישהו שינה את מקום הקנייה בינתיים");
    await expect(b.getByLabel("שם", { exact: true })).toHaveValue(renamed);
    await expect(b.getByRole("checkbox", { name: "קפה ותה" })).not.toBeChecked();
    await shot(b, "store-stale-form");
    // Saving again with the new values works.
    await b.getByRole("checkbox", { name: "קפה ותה" }).check();
    await b.getByRole("button", { name: "שמירה" }).click();
    await expect(b).toHaveURL(/\/settings\/stores$/);
    await expect(row(b, renamed)).toContainText("קפה ותה");
  } finally {
    await b.close();
    await deleteStore(a, renamed);
    await deleteStore(a, name);
  }
});

test("shopping settings: מתקדם stays open after save, reset asks first and says it was done", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/shopping");
  await page.getByText("מתקדם").click();
  await page.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר").fill("30");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("status")).toHaveText("נשמר");
  await expect(page.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר")).toBeVisible();

  // Not now: nothing changes.
  await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("לחזור לברירות המחדל?");
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(page.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר")).toHaveValue("30");

  await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
  await page.getByRole("button", { name: "כן, לאפס" }).click();
  await expect(page.getByRole("status")).toHaveText("חזרנו לברירות המחדל");
  await page.getByText("מתקדם").click();
  await expect(page.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר")).toHaveValue("60");
  await shot(page, "shopping-reset-done");
});

test("actions log: a search with no results says nothing was found and can be cleared", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/audit?tab=history");
  await page.getByRole("searchbox", { name: "חיפוש" }).fill("zzzqqq");
  await page.getByRole("button", { name: "סינון" }).click();
  const empty = page.getByTestId("history-empty");
  await expect(empty).toContainText("לא נמצאו פעולות ל״zzzqqq״");
  await expect(empty).not.toContainText("יירשמו כאן");
  await page.getByRole("link", { name: "ניקוי סינון" }).click();
  await expect(page.getByRole("searchbox", { name: "חיפוש" })).toHaveValue("");
});
