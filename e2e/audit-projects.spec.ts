import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("projects: create, rename, change stage, task, delete: events and the full projects list", async ({ page }, testInfo) => {
  await signIn(page);
  const name = `מרפסת-${testInfo.retry}-${Date.now() % 100000}`;
  const renamed = `${name}-חדש`;

  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  // New projects start "בעבודה"; start as an idea so the stage change is logged later.
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const projectUrl = page.url();

  const tasks = page.getByTestId("list-task");
  await tasks.getByLabel("משימה חדשה").fill("לצבוע");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await tasks.getByRole("checkbox", { name: "לצבוע" }).click();
  await expect(tasks.getByRole("checkbox", { name: "לצבוע" })).toBeChecked();

  // Rename and move to "בעבודה".
  await page.getByText("עריכת פרויקט").click();
  await page.getByLabel("שם הפרויקט").fill(renamed);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: renamed, level: 1 })).toBeVisible();

  // Alive: in the full list with its stage.
  await page.goto("/settings");
  await page.getByRole("link", { name: "פעולות" }).click();
  await page.getByRole("link", { name: "פרויקטים", exact: true }).click();
  await expect(page).toHaveURL(/tab=projects/);
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page.getByTestId("projects-row")).toHaveCount(1);
  await expect(page.getByTestId("projects-row")).toContainText("בעבודה");
  await expect(page.getByTestId("projects-row")).toContainText("נוצר");

  // Delete: it stays in the full list as deleted.
  await page.goto(projectUrl);
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.goto("/settings/audit?tab=projects");
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page.getByTestId("projects-row")).toHaveCount(1);
  await expect(page.getByTestId("projects-row")).toContainText("נמחק");

  await page.getByRole("link", { name: "היסטוריה" }).click();
  await page.getByLabel("חלק באפליקציה").selectOption({ label: "פרויקטים" });
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  const rows = page.getByTestId("audit-row");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toContainText("מחיקה");
  // The rename and the stage change come from one save, so their order is not fixed.
  await expect(rows.filter({ hasText: "שינוי שלב" })).toContainText("שלב: רעיון ← בעבודה");
  await expect(rows.filter({ hasText: `שם: ${name} ← ${renamed}` })).toHaveCount(1);
  await expect(rows.nth(3)).toContainText("סימון כבוצע");
  await expect(rows.nth(4)).toContainText("משימה: לצבוע");
  await expect(rows.nth(5)).toContainText("הוספה");
  await shot(page, "audit-projects");
});
