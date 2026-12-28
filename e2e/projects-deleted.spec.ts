import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

async function newProject(page: Page, name: string) {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

async function deleteProject(page: Page) {
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
}

test("partner deletes the project: typed task stays and the page says it was deleted", async ({ page, context }) => {
  await signIn(page);
  await newProject(page, `פרויקט ${uid()}`);
  const other = await context.newPage();
  await other.goto(page.url());
  await deleteProject(other);

  await page.getByLabel("משימה חדשה").fill("לקנות מברגה");
  await page.getByTestId("list-task").getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "הפרויקט נמחק" })).toBeVisible();
  await expect(page.getByLabel("משימה חדשה")).toHaveValue("לקנות מברגה");
  await shot(page, "project-deleted-while-typing");

  await page.reload();
  await expect(page.getByRole("heading", { name: "הפרויקט נמחק" })).toBeVisible();
});

test("partner deletes the task while it is being edited: the edit stays with a message", async ({ page, context }) => {
  await signIn(page);
  await newProject(page, `פרויקט ${uid()}`);
  await page.getByLabel("משימה חדשה").fill("פריימר");
  await page.getByTestId("list-task").getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByRole("button", { name: "עריכה: פריימר" })).toBeEnabled();
  await page.reload();

  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקה: פריימר" }).click();
  await expect(other.getByRole("button", { name: "עריכה: פריימר" })).toHaveCount(0);
  await other.waitForTimeout(500);

  await page.getByRole("button", { name: "עריכה: פריימר" }).click();
  await page.getByLabel("המשימה", { exact: true }).fill("פריימר לבן, 2 שכבות");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "השורה נמחקה" })).toBeVisible();
  await expect(page.getByLabel("המשימה", { exact: true })).toHaveValue("פריימר לבן, 2 שכבות");
});

test("partner deletes the project while it is being edited: the form keeps what was typed", async ({ page, context }) => {
  await signIn(page);
  await newProject(page, `פרויקט ${uid()}`);
  await page.getByText("עריכת פרויקט").click();
  const other = await context.newPage();
  await other.goto(page.url());
  await deleteProject(other);

  const typed = `שם חדש ${uid()}`;
  await page.getByLabel("שם הפרויקט").fill(typed);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "הפרויקט נמחק" })).toBeVisible();
  await expect(page.getByLabel("שם הפרויקט")).toHaveValue(typed);
});

test("partner deleted the task: ticking it says so, the row goes after the toast (#1676)", async ({ page, context }) => {
  await signIn(page);
  await newProject(page, `פרויקט ${uid()}`);
  await page.getByLabel("משימה חדשה").fill("לצבוע תקרה");
  await page.getByTestId("list-task").getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByRole("button", { name: "עריכה: לצבוע תקרה" })).toBeEnabled();
  await page.reload();

  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקה: לצבוע תקרה" }).click();
  await expect(other.getByRole("button", { name: "עריכה: לצבוע תקרה" })).toHaveCount(0);
  await other.waitForTimeout(500);

  await page.getByRole("checkbox", { name: "לצבוע תקרה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "לצבוע תקרה נמחק בינתיים" })).toBeVisible();
  await shot(page, "project-tick-deleted-task");
  await expect(page.getByRole("button", { name: "עריכה: לצבוע תקרה" })).toHaveCount(0, { timeout: 10000 });
});
