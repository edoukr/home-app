import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("one-tap stage with undo; finishing ticks open items and clears the shopping list", async ({ page }) => {
  await signIn(page);
  const name = `צביעה ${Date.now()}`;
  const paint = `צבע לבן ${Date.now()}`;

  // New projects start in progress: the form is on "בעבודה".
  await page.goto("/projects/new");
  await expect(page.getByRole("radio", { name: "בעבודה" })).toBeChecked();
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByLabel("תקציב (₪, לא חובה)").fill("2500");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("project-toast")).toContainText("הפרויקט נוסף");

  await page.getByTestId("list-task").getByLabel("משימה חדשה").fill("ללטש");
  await page.getByTestId("list-task").getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("list-task").getByText("ללטש")).toBeVisible();
  await page.getByTestId("list-buy").getByLabel("פריט לקנייה").fill(paint);
  await page.getByTestId("list-buy").getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("list-buy").getByText(paint)).toBeVisible();

  // The status line sits right under the title.
  await expect(page.getByTestId("status-line")).toContainText("בעבודה מאז");

  // The card on /projects: one line, no status chip.
  await page.goto("/projects");
  const card = page.locator(".proj-card", { hasText: name });
  await expect(card.getByTestId("card-line")).toContainText("הבא: ללטש · 1 לקנות");
  await expect(card.locator(".proj-status")).toHaveCount(0);
  await card.click();

  // The paint is on the shopping list.
  await page.goto("/inventory/shopping");
  await expect(page.getByText(paint)).toBeVisible();
  await page.goto("/projects");
  await page.locator(".proj-card", { hasText: name }).click();

  // Finish: a sheet asks about the open items. Then undo.
  await page.getByTestId("stage-sheet").locator("summary").click();
  await expect(page.getByTestId("stage-sheet")).toContainText("נשארו משימה אחת ופריט אחד לקנות");
  await shot(page, "project-finish-sheet");
  await expect(page.getByTestId("stage-sheet-money")).toContainText("לא ייספר כהוצאה");
  await page.getByRole("button", { name: "לסמן את המשימות כבוצעות" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  await expect(page.getByTestId("project-toast")).toContainText("הפרויקט הושלם");
  await page.getByTestId("project-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה");

  // Back in progress: the unbought paint is on the shopping list again.
  await page.goto("/inventory/shopping");
  await expect(page.getByText(paint)).toBeVisible();
});

test("project-added toast shows once, on one line, and can be closed", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`חד פעמי ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  const toast = page.getByTestId("project-toast");
  await expect(toast).toContainText("הפרויקט נוסף");
  await expect(page).not.toHaveURL(/added=/);
  const text = toast.locator("span");
  const box = await text.boundingBox();
  const lineHeight = await text.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || 24);
  expect(box!.height).toBeLessThan(lineHeight * 1.5);

  await toast.getByRole("button", { name: "סגירה" }).click();
  await expect(toast).toHaveCount(0);

  // No task yet: a reload must not bring the toast back.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(toast).toHaveCount(0);
});

test("status line shows the year and a future stage date is refused", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`תאריך ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה מאז היום");
  await page.getByText("עריכת פרויקט").click();
  await page.getByLabel("תאריך: בעבודה").fill("01/01/2030");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("התאריך עוד לא הגיע").first()).toBeVisible();
  await page.getByLabel("תאריך: בעבודה").fill("01/06/2025");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה מאז 01/06/2025");
});
