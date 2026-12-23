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
  await expect(a.getByTestId("status-line")).toContainText("הושלם");

  await b.getByLabel("הערה (לא חובה)").fill("הערה מהטלפון השני");
  await b.getByRole("button", { name: "שמירה" }).click();
  // What I typed stays, and the message at the top says what is different on their side.
  await expect(b.getByTestId("stale-note")).toContainText("מישהו שמר לפניכם");
  await expect(b.getByTestId("stale-note")).toContainText("סטטוס");
  // The note is on screen and focused, not left above the save button.
  await expect(b.getByTestId("stale-note")).toBeInViewport();
  await expect(b.getByTestId("stale-note")).toBeFocused();
  await expect(b.getByLabel("הערה (לא חובה)")).toHaveValue("הערה מהטלפון השני");
  await shot(b, "project-stale-form");
  // Their stage is already merged into my form and the note does not blame them for my own edit.
  await expect(b.getByRole("radio", { name: "הושלם" })).toBeChecked();
  await expect(b.getByTestId("stale-note")).not.toContainText("הערה");
  // Save again without touching anything: both changes stay.
  await b.getByRole("button", { name: "שמירה" }).click();
  await expect(b.locator(".proj-note")).toHaveText("הערה מהטלפון השני");
  await expect(b.getByTestId("status-line")).toContainText("הושלם");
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
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה");
  await page.getByText("עריכת פרויקט").click();
  await expect(page.getByTestId("timeline").getByText("הושלם")).toBeVisible();
  await expect(page.getByTestId("timeline").locator(".tl-stage[data-state=future] small")).toHaveCount(0);
});

test("going back a stage says which dates were dropped, and undo puts them back", async ({ page }) => {
  await signIn(page);
  await newProject(page, `חזרה ${Date.now()}`);
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");

  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה");
  const toast = page.getByTestId("saved-toast");
  await expect(toast).toContainText("התאריך של שלב ״הושלם״ נמחק");
  await shot(page, "project-back-stage-undo");
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  await expect(page.getByTestId("timeline").locator(".tl-stage[data-state=current] small")).toHaveText(/\d{2}\/\d{2}\/\d{4}/);
});

test("stage date fields: labels above, no sample date, error under the wrong field", async ({ page }) => {
  await signIn(page);
  await newProject(page, `תאריכים ${Date.now()}`);
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  const fields = ["רעיון", "בעבודה", "הושלם"].map((s) => page.getByLabel(`תאריך: ${s}`));
  await expect(fields[2]).toHaveAttribute("placeholder", "יום/חודש/שנה");
  const boxes = await Promise.all(fields.map((f) => f.boundingBox()));
  expect(boxes[0]?.x).toBeCloseTo(boxes[1]?.x ?? -1, 0);
  expect(boxes[0]?.width).toBeCloseTo(boxes[2]?.width ?? -1, 0);
  await fields[1].fill("בדיקה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator("label.field", { has: fields[1] }).locator(".field-error")).toContainText("יום/חודש/שנה");
  await expect(page.locator("label.field", { has: fields[0] }).locator(".field-error")).toHaveCount(0);
  await fields[1].fill("31/02/2026");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator("label.field", { has: fields[1] }).locator(".field-error")).toHaveText("אין 31 בפברואר");
  await shot(page, "project-date-fields");
});

test("stage date fields show only for stages reached, so a typed date is never dropped", async ({ page }) => {
  await signIn(page);
  await newProject(page, `עתיד ${Date.now()}`);
  await page.getByText("עריכת פרויקט").click();
  await expect(page.getByLabel("תאריך: בעבודה")).toBeVisible();
  await expect(page.getByLabel("תאריך: הושלם")).toBeHidden();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await expect(page.getByLabel("תאריך: הושלם")).toBeVisible();
  await page.getByRole("radio", { name: "רעיון" }).check();
  await expect(page.getByLabel("תאריך: בעבודה")).toBeHidden();
});
