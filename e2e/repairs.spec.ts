import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("שירות: add a repair, see it on היום, edit, mark it fixed, delete another; projects and house book show", async ({ page }) => {
  // The first name shown for this account would be "partner" (email start).
  const person = "partner";
  await signIn(page, "partner@example.com");
  const name = `ברז במטבח ${uid()}`;
  const other = `דלת ${uid()}`;
  const project = `שיפוץ אמבטיה ${uid()}`;

  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(project);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  await page.goto("/chores");
  await page.getByRole("link", { name: "+ חדש" }).click();
  await page.getByLabel("מה לתקן").fill(name);
  await page.getByLabel("הערה (לא חובה)").fill("מטפטף בלילה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores$/);

  const row = page.getByTestId("repair-row").filter({ hasText: name });
  await expect(row).toContainText("מטפטף בלילה");
  await expect(row).toContainText(/נוסף \d\d\/\d\d/);
  await expect(page.getByTestId("service-project").filter({ hasText: project })).toContainText("אין משימות פתוחות");
  await expect(page.getByTestId("house-book-link")).toContainText("אחריות, טכנאים, הוראות");
  await expect(page.locator("main")).not.toContainText(person);
  await shot(page, "service-today");

  // Edit.
  await row.getByRole("link").click();
  await page.getByLabel("הערה (לא חובה)").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  await expect(row).not.toContainText("מטפטף");

  // A second one, deleted after the confirm.
  await page.getByRole("link", { name: "+ חדש" }).click();
  await page.getByLabel("מה לתקן").fill(other);
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByTestId("repair-row").filter({ hasText: other }).getByRole("link").click();
  await expect(page.locator("main")).not.toContainText(person);
  await page.getByRole("button", { name: "מחיקת תיקון" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  await expect(page.getByTestId("repair-row").filter({ hasText: other })).toHaveCount(0);

  // Fixed: it leaves the list.
  await row.getByRole("button", { name: `סימון כתוקן: ${name}` }).click();
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("repair-row").filter({ hasText: name })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(person);
});

test("שירות: an empty repair name is refused", async ({ page }) => {
  await signIn(page);
  await page.goto("/repairs/new");
  await page.getByLabel("מה לתקן").fill("   ");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "כותבים מה לתקן" })).toBeVisible();
});
