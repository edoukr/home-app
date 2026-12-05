import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("create a project, add tasks and to-buy items, tick, check counts, total and home room", async ({ page }) => {
  await signIn(page);
  const name = `מדף ${Date.now()}`;

  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  // Stages start at "רעיון"; "הושלם" is not offered when creating.
  await expect(page.getByRole("radio")).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "הושלם" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "רעיון" })).toBeChecked();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("בחדר השינה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.locator(".proj-note")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("הפרויקט נוסף");
  await expect(page.getByRole("link", { name: "הוספת משימה ראשונה" })).toBeVisible();
  await shot(page, "project-added");
  // Delete is a quiet text button at the end, never a primary button.
  await expect(page.getByRole("button", { name: "מחיקת פרויקט" })).toHaveClass(/text-button/);
  await expect(page.locator("main .button-danger")).toHaveCount(0);

  const tasks = page.getByTestId("list-task");
  const buy = page.getByTestId("list-buy");

  for (const t of ["למדוד את הקיר", "לקדוח"]) {
    await tasks.getByLabel("משימה חדשה").fill(t);
    await tasks.getByRole("button", { name: "הוספה" }).click();
    await expect(tasks.getByText(t)).toBeVisible();
  }
  await expect(page.getByTestId("buy-total")).toHaveCount(0);
  for (const [text, price] of [["לוח עץ", "120"], ["ברגים", "15.5"], ["שמן", ""]]) {
    await buy.getByLabel("פריט לקנייה").fill(text);
    await buy.getByLabel("מחיר (₪, לא חובה)").fill(price);
    await buy.getByRole("button", { name: "הוספה" }).click();
    await expect(buy.getByText(text)).toBeVisible();
  }
  await expect(page.getByTestId("buy-total")).toContainText("₪135.50");

  // A bad price shows an error and adds nothing.
  await buy.getByLabel("פריט לקנייה").fill("מסמרים");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("abc");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.locator(".field-error")).toContainText("המחיר");
  await expect(buy.getByText("מסמרים · ")).toHaveCount(0);

  // Tick one task and one to-buy item.
  for (const list of [tasks, buy]) {
    const box = await list.getByRole("checkbox").first().boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await tasks.getByRole("checkbox", { name: "למדוד את הקיר" }).click();
  await expect(tasks.getByRole("checkbox", { name: "למדוד את הקיר" })).toBeChecked();
  await buy.getByRole("checkbox", { name: "לוח עץ · ₪120" }).click();
  await expect(buy.getByRole("checkbox", { name: "לוח עץ · ₪120" })).toBeChecked();
  await expect(page.getByTestId("buy-total")).toContainText("₪15.50");

  await page.goto("/projects");
  const card = page.getByRole("link", { name }).first();
  await expect(card).toContainText("בעבודה");
  await expect(card).toContainText("לקדוח");
  await expect(card).toContainText("1 מתוך 2");
  await shot(page, "projects-cards");

  await page.goto("/");
  await expect(page.locator(".room-workshop .room-live")).toHaveText(/הבא: .+|(פרויקט אחד|\d+ פרויקטים) בעבודה/);
  await shot(page, "home-project-next-task");
});

test("delete a to-buy item and a project (each asks first), done projects are folded", async ({ page }) => {
  await signIn(page);
  const name = `צביעה ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  const tasks = page.getByTestId("list-task");
  await tasks.getByLabel("משימה חדשה").fill("לשפשף");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText("לשפשף")).toBeVisible();
  await tasks.getByRole("button", { name: "מחיקה: לשפשף" }).click();
  await tasks.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(tasks.getByText("לשפשף")).toBeVisible();
  await tasks.getByRole("button", { name: "מחיקה: לשפשף" }).click();
  await tasks.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(tasks.getByText("לשפשף")).toHaveCount(0);

  // Mark done through the edit form: it moves into the folded list.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".room-header p")).toHaveText("הושלם");
  await page.goto("/projects");
  await expect(page.getByTestId("active-projects").getByText(name)).toHaveCount(0);
  await page.getByText(/^הושלמו \(/).click();
  await expect(page.getByTestId("done-projects").getByText(name)).toBeVisible();

  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByText(name)).toHaveCount(0);
});

test("task error clears on typing and when another form succeeds", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`שגיאה ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const tasks = page.getByTestId("list-task");
  const buy = page.getByTestId("list-buy");

  await tasks.getByLabel("משימה חדשה").fill("   ");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.locator(".field-error")).toBeVisible();
  await tasks.getByLabel("משימה חדשה").fill("א");
  await expect(tasks.locator(".field-error")).toHaveCount(0);

  await tasks.getByLabel("משימה חדשה").fill("   ");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.locator(".field-error")).toBeVisible();
  await buy.getByLabel("פריט לקנייה").fill("בורגים");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText("בורגים")).toBeVisible();
  await expect(tasks.locator(".field-error")).toHaveCount(0);
  await expect(tasks.getByLabel("משימה חדשה")).toHaveAttribute("aria-invalid", "false");
});

test("shows an error for a missing name and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill("   ");
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("הערה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("צריך שם");
  await expect(page.getByLabel("הערה (לא חובה)")).toHaveValue("הערה");
});

test("timeline with stage dates, budget and costs", async ({ page }) => {
  await signIn(page);
  const name = `מטבח ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByLabel("תקציב (₪, לא חובה)").fill("5000");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  // Idea is the current stage with a date; later stages are faint.
  const timeline = page.getByTestId("timeline");
  await expect(timeline.locator('[data-state="current"]')).toContainText("רעיון");
  await expect(timeline.locator('[data-state="current"] small')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  await expect(timeline.locator('[data-state="future"]')).toHaveCount(2);
  await expect(page.getByTestId("budget-text")).toHaveText("₪0 מתוך ₪5,000");

  // Move to "in progress" with a typed date for the idea stage; the idea folds into one row.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByLabel("תאריך: רעיון").fill("01/11/2026");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(timeline.locator('[data-state="past"]')).toContainText("רעיון 01/11/2026");
  await expect(timeline.locator('[data-state="current"]')).toContainText("בעבודה");
  await expect(timeline.locator('[data-state="future"]')).toHaveCount(1);

  // A bad date shows an error.
  await page.getByText("עריכת פרויקט").click();
  await page.getByLabel("תאריך: רעיון").fill("99/99/2026");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("יום/חודש/שנה");

  // Costs entered on the project.
  await page.goto(page.url());
  const costs = page.getByTestId("costs");
  await costs.getByLabel("תיאור העלות").fill("ארונות");
  await costs.getByLabel("סכום (₪)").fill("3200");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.getByText("ארונות · ₪3,200")).toBeVisible();
  await expect(page.getByTestId("budget-text")).toHaveText("₪3,200 מתוך ₪5,000");
  await costs.getByLabel("תיאור העלות").fill("שיש");
  await costs.getByLabel("סכום (₪)").fill("abc");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.locator(".field-error")).toContainText("הסכום");
  await costs.getByLabel("סכום (₪)").fill("2000.50");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("budget-text")).toContainText("₪5,200.50 מתוך ₪5,000");
  await expect(page.getByTestId("budget-text")).toContainText("חריגה");
  await shot(page, "project-timeline");

  await costs.getByRole("button", { name: "מחיקה: שיש · ₪2,000.50" }).click();
  await costs.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("₪3,200 מתוך ₪5,000");
});
