import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function newProject(page: Page, name: string, status = "בעבודה") {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: status }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

test("fast taps tick the rows tapped, and rows stay in place", async ({ page }) => {
  await signIn(page);
  await newProject(page, `טיקים ${Date.now()}`);
  const tasks = page.getByTestId("list-task");
  const names = ["לכסות רצפה", "ללטש", "סלוטייפ", "שכבה שנייה"];
  for (const t of names) {
    await tasks.getByLabel("משימה חדשה").fill(t);
    await tasks.getByRole("button", { name: "הוספה" }).click();
    await expect(tasks.getByText(t)).toBeVisible();
  }
  // Tap 1, 2, 3 quickly (no waiting for the server between taps).
  for (const t of names.slice(0, 3)) await tasks.getByRole("checkbox", { name: t }).click({ delay: 0 });
  for (const t of names.slice(0, 3)) await expect(tasks.getByRole("checkbox", { name: t })).toBeChecked();
  await expect(tasks.getByRole("checkbox", { name: "שכבה שנייה" })).not.toBeChecked();
  // Same order as before the taps.
  await expect(tasks.getByRole("checkbox")).toHaveText(["✓", "✓", "✓", ""]);
  await shot(page, "project-fast-ticks");
  // After a reload the ticked rows sink to the bottom.
  await page.reload();
  await expect(tasks.getByRole("checkbox").first()).toHaveAccessibleName("שכבה שנייה");
});

test("a stale edit form is refused and shows the new values", async ({ page: a }) => {
  // Two open pages of the same project (the same session is enough to see the stale save).
  const b = await a.context().newPage();
  await signIn(a);
  const name = `גרסה ${Date.now()}`;
  await newProject(a, name);
  await b.goto(a.url());
  await b.getByText("עריכת פרויקט").click();

  await a.getByText("עריכת פרויקט").click();
  await a.getByRole("radio", { name: "הושלם" }).check();
  await a.getByRole("button", { name: "שמירה" }).click();
  await expect(a.locator(".room-header p")).toHaveText("הושלם");

  await b.getByLabel("הערה (לא חובה)").fill("הערה מהטלפון השני");
  await b.getByRole("button", { name: "שמירה" }).click();
  await expect(b.locator(".field-error")).toContainText("מישהו שינה את הפרויקט בינתיים");
  await expect(b.getByRole("radio", { name: "הושלם" })).toBeChecked();
  await expect(b.getByLabel("הערה (לא חובה)")).toHaveValue("");
  await shot(b, "project-stale-form");
  // Saving again, with the new values, works.
  await b.getByLabel("הערה (לא חובה)").fill("הערה מהטלפון השני");
  await b.getByRole("button", { name: "שמירה" }).click();
  await expect(b.locator(".proj-note")).toHaveText("הערה מהטלפון השני");
  await expect(b.locator(".room-header p")).toHaveText("הושלם");
  await b.close();
});

test("note with line breaks, too big amounts and wrong stage dates are explained", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`שורות ${Date.now()}`);
  await page.getByLabel("הערה (לא חובה)").fill(Array.from({ length: 20 }, (_, i) => `שורה ${i}`).join("\n").padEnd(500, "א"));
  await page.getByLabel("תקציב (₪, לא חובה)").fill("99999999");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toHaveText("הסכום גדול מדי, המקסימום הוא ₪1,000,000");
  await page.getByLabel("תקציב (₪, לא חובה)").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("שמן");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("99999999");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.locator(".field-error")).toContainText("גדול מדי");
  const costs = page.getByTestId("costs");
  await costs.getByRole("textbox").first().fill("עבודה");
  await costs.getByRole("textbox").nth(1).fill("2000000");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.locator(".field-error")).toContainText("גדול מדי");

  // Done before the start is refused; going back clears the later stage.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByLabel("תאריך: הושלם").fill("01/01/2020");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error", { hasText: "לפני" })).toBeVisible();
  await page.getByLabel("תאריך: הושלם").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".room-header p")).toHaveText("הושלם");
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".room-header p")).toHaveText("בעבודה");
  await expect(page.getByTestId("timeline").getByText("הושלם")).toBeVisible();
  await expect(page.getByTestId("timeline").locator(".tl-stage[data-state=future] small")).toHaveCount(0);
});
