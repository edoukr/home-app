import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("a finished project shows no expected spend and says when it finished", async ({ page }) => {
  await signIn(page);
  const name = `סיום ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("צבע");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("450.5");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("עוד ₪450.50 לקנות");

  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  await expect(page.getByTestId("status-line")).not.toContainText("מאז");
  await expect(page.getByTestId("budget-text")).toHaveCount(0);
  await expect(page.getByTestId("buy-total")).toHaveCount(0);
  await expect(page.getByTestId("list-buy").getByText("צבע")).toBeVisible();
});

test("create a project, add tasks and to-buy items, tick, check counts, total and home room", async ({ page }) => {
  await signIn(page);
  const name = `מדף ${Date.now()}`;

  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  // New projects start "בעבודה"; "הושלם" is not offered when creating.
  await expect(page.getByRole("radio")).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "הושלם" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "בעבודה" })).toBeChecked();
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
  await expect(page.getByTestId("budget-text")).toHaveText("עוד ₪135.50 לקנות");
  await expect(page.getByTestId("buy-total")).toHaveCount(0);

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
  await buy.getByRole("button", { name: "רק לסמן" }).click();
  await expect(buy.getByRole("checkbox", { name: "לוח עץ · ₪120" })).toBeChecked();
  await expect(page.getByTestId("buy-total")).toHaveCount(0);
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪120 · עוד ₪15.50 לקנות");
  await shot(page, "project-planned-spend");

  await page.goto("/projects");
  const card = page.getByRole("link", { name }).first();
  await expect(card.getByTestId("card-line")).toContainText("₪120 · עוד ₪15.50");
  // Money parts stay whole while they fit; the line can still break between parts.
  for (const part of await card.getByTestId("line-part").all()) {
    if (!(await part.textContent())?.includes("₪")) continue;
    await expect(part).toHaveCSS("display", "inline-block");
  }
  await expect(card).not.toContainText("צפוי");
  await expect(card).toContainText("2 לקנות");
  await expect(card).toContainText("לקדוח");
  await expect(card).not.toContainText("מתוך");
  await shot(page, "projects-cards");

  // Projects are a tab of שירות now.
  await expect(page.getByRole("group", { name: "שירות" }).getByRole("button", { name: "פרויקטים", exact: true })).toHaveAttribute("aria-pressed", "true");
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
  // One tap deletes; the toast brings it back.
  await tasks.getByRole("button", { name: "מחיקה: לשפשף" }).click();
  await expect(tasks.getByText("לשפשף")).toHaveCount(0);
  await expect(page.getByTestId("undo-toast")).toContainText("נמחק: לשפשף");
  await page.getByTestId("undo-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(tasks.getByText("לשפשף")).toBeVisible();
  await expect(page.getByTestId("undo-toast")).toHaveCount(0);
  await tasks.getByRole("button", { name: "מחיקה: לשפשף" }).click();
  await expect(tasks.getByText("לשפשף")).toHaveCount(0);

  // Mark done through the edit form: it moves into the folded list.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  await page.goto("/projects");
  await expect(page.getByTestId("active-projects").getByText(name)).toHaveCount(0);
  await page.getByText("הושלמו", { exact: true }).click();
  await expect(page.getByTestId("done-projects").getByText(name)).toBeVisible();

  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(name);
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/projects/);
  await expect(page.getByTestId("deleted-toast")).toContainText(`הפרויקט ${name} נמחק`);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  // Undo brings the project back with its content.
  await page.getByTestId("deleted-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("deleted-toast")).toBeVisible();
  // The undo toast stays until closed.
  await page.getByTestId("deleted-toast").getByRole("button", { name: "סגירה" }).click();
  await expect(page.getByTestId("deleted-toast")).toHaveCount(0);
  await page.goto("/projects");
  await expect(page.getByText(name)).toHaveCount(0);
});

test("a bought item with a price counts as spent without typing it again", async ({ page }) => {
  await signIn(page);
  const name = `מדפים ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByLabel("תקציב (₪, לא חובה)").fill("1000");
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("מדף אלון");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("180");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText("מדף אלון")).toBeVisible();
  await expect(page.getByTestId("bought-cost")).toHaveCount(0);

  await buy.getByRole("checkbox", { name: /מדף אלון/ }).click();
  await buy.getByRole("button", { name: "רק לסמן" }).click();
  await expect(page.getByTestId("bought-cost")).toContainText("מדף אלון · ₪180");
  await expect(page.getByTestId("bought-cost")).toContainText("מהרשימה");
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪180 מתוך ₪1,000");
  await shot(page, "project-bought-cost");

  await buy.getByRole("checkbox", { name: /מדף אלון/ }).click();
  await expect(page.getByTestId("bought-cost")).toHaveCount(0);
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪0 מתוך ₪1,000 · עוד ₪180 לקנות");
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
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪0 מתוך ₪5,000");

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
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪3,200 מתוך ₪5,000");
  await costs.getByLabel("תיאור העלות").fill("שיש");
  await costs.getByLabel("סכום (₪)").fill("abc");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.locator(".field-error")).toContainText("הסכום");
  await costs.getByLabel("סכום (₪)").fill("2000.50");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪5,200.50 מתוך ₪5,000");
  await expect(page.getByTestId("budget-text")).toHaveAttribute("data-over", "true");
  await shot(page, "project-timeline");

  await costs.getByRole("button", { name: "מחיקה: שיש · ₪2,000.50" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪3,200 מתוך ₪5,000");
  await page.getByTestId("undo-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪5,200.50 מתוך ₪5,000");
  await costs.getByRole("button", { name: "מחיקה: שיש · ₪2,000.50" }).click();
  await expect(page.getByTestId("budget-text")).toHaveText("שולם ₪3,200 מתוך ₪5,000");
});

test("a long money line wraps between parts: no sideways scroll at 412px and 320px", async ({ page }) => {
  await signIn(page);
  const name = `רוחב ${Date.now().toString(36)}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByLabel("תקציב (₪, לא חובה)").fill("6000");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const url = page.url();
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("אריחים");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("1106.5");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText("אריחים")).toBeVisible();
  await page.getByLabel("תיאור העלות").fill("שרברב");
  await page.getByLabel("סכום (₪)").fill("1928.5");
  await page.getByRole("button", { name: "הוספה" }).last().click();
  await expect(page.getByTestId("budget-text")).toContainText("שולם ₪1,928.50 מתוך ₪6,000");

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(url);
    await expect(page.getByTestId("budget-text")).toContainText("עוד ₪1,106.50 לקנות");
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.goto("/projects");
    await expect(page.getByRole("link", { name }).first().getByTestId("card-line")).toContainText("₪1,106.50");
    expect(await overflow()).toBeLessThanOrEqual(0);
  }
});
