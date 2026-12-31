import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("filter chips do not add history: the back link leaves in one tap", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "היסטוריית עדכונים" }).click();
  await page.getByTestId("filters").getByRole("link", { name: "רייזאפ" }).click();
  await expect(page).toHaveURL(/source=riseup/);
  await page.getByTestId("filters").getByRole("link", { name: "מייל" }).click();
  await expect(page).toHaveURL(/source=gmail/);
  await shot(page, "syncs-back-after-chips");
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.getByRole("link", { name: "ניטור" }).click();
  await page.getByTestId("periods").getByRole("link", { name: "7 ימים" }).click();
  await page.getByTestId("periods").getByRole("link", { name: "30 יום" }).click();
  await expect(page).toHaveURL(/period=30d/);
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.getByRole("link", { name: "פעולות" }).click();
  await page.getByRole("link", { name: "הוצאות", exact: true }).click();
  await expect(page).toHaveURL(/tab=all/);
  await page.getByRole("link", { name: "מוצרים", exact: true }).click();
  await expect(page).toHaveURL(/tab=items/);
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("the back link label matches where it goes after returning from a sub-screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name: "→ ניהול" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("link", { name: "ניטור" }).click();
  await expect(page.getByRole("link", { name: "→ ניהול" })).toBeVisible();
  await expect(page.getByRole("link", { name: "→ מקומות קנייה" })).toHaveCount(0);
});

test("room pages have no back link; sub-screens name their parent", async ({ page }) => {
  await signIn(page);
  for (const room of ["/chores", "/inventory", "/expenses"]) {
    await page.goto(room);
    await expect(page.locator("a.back")).toHaveCount(0);
  }
  // Switching rooms never leaves a "last room" label behind.
  await page.goto("/inventory");
  await page.getByRole("link", { name: "שירות" }).last().click();
  await expect(page).toHaveURL(/\/chores/);
  await expect(page.locator("a.back")).toHaveCount(0);

  await page.goto("/chores/all");
  await expect(page.locator("a.back")).toHaveCount(0);
  // A fresh tab has no earlier page: the label is the default parent.
  const fresh = await page.context().newPage();
  await fresh.goto("/projects/new");
  await expect(fresh.locator("a.back")).toHaveText("→ פרויקטים");
});

test("pause page opened again from the banner: back says היום and goes to היום", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/pause");
  const end = page.getByTestId("pause-end");
  if ((await end.count()) > 0) {
    await end.click();
    await expect(page).toHaveURL(/\/chores$/);
  }
  try {
    await page.goto("/chores/all");
    await page.getByTestId("room-more").click();
    await page.getByRole("dialog", { name: "הגדרות השירות" }).getByRole("link", { name: "הפסקה במטלות" }).click();
    await expect(page).toHaveURL(/\/chores\/pause/);
    await page.getByLabel("מתי חוזרים").fill("17/12/2026");
    await page.getByRole("button", { name: "מתחילים הפסקה" }).click();
    await expect(page).toHaveURL(/\/chores$/);
    await page.getByTestId("pause-banner").getByRole("link", { name: "שינוי" }).click();
    await expect(page).toHaveURL(/\/chores\/pause/);
    await expect(page.locator("a.back")).toHaveText("→ היום");
    await shot(page, "pause-back-label");
    await page.locator("a.back").click();
    await expect(page).toHaveURL(/\/chores$/);
  } finally {
    await page.goto("/chores/pause");
    const e = page.getByTestId("pause-end");
    if ((await e.count()) > 0) await e.click();
  }
});

test("new project is named on the next screen's back link", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  // Straight to the next screen in the app (a full load would count as coming from outside).
  await page.evaluate(() => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push("/chores/new"));
  await expect(page).toHaveURL(/\/chores\/new/);
  // During the push the old page is still mounted, so `a.back` can match two links: ask for the new one by name.
  await expect(page.getByRole("link", { name: "→ פרויקט חדש" })).toBeVisible();
});

test("trends: tapping a bar keeps the scroll and adds no history", async ({ page }) => {
  await signIn(page);
  // Trends shows the bars only when there is spending.
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("10");
  await page.getByRole("radio", { name: "אחר" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.getByRole("button", { name: "מגמות", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/trends\?from=%2F$/);
  await page.getByTestId("trend-detail").scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await page.getByTestId("trend-bar").first().click();
  await expect(page).toHaveURL(/sel=/);
  await page.getByTestId("trend-bar").nth(1).click();
  await expect(page).toHaveURL(/sel=/);
  await page.getByRole("button", { name: "3 חודשים" }).click();
  await expect(page.getByTestId("trend-bar")).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  // A tab is a sibling of the month: back leaves the room.
  await expect(page.locator("a.back")).toHaveCount(0);
  await page.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("project edit: ביטול closes the section and stays on the project", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  const name = `ביטול ${Date.now()}`;
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/?]+$/);
  const url = page.url();

  await page.getByText("עריכת פרויקט").click();
  await page.getByLabel("שם הפרויקט").fill("שם אחר");
  await page.getByRole("button", { name: "ביטול" }).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByText("עריכת פרויקט").click();
  await expect(page.getByLabel("שם הפרויקט")).toHaveValue(name);
});

test("meal edit: save and ביטול return to the meal", async ({ page }) => {
  await signIn(page);
  await page.goto("/meals/new");
  const name = `ארוחה ${Date.now()}`;
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/(?!new)[^/?]+/);
  const meal = new URL(page.url()).pathname;

  // Open from the list, so the meal page carries from=/meals.
  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(new RegExp(`${meal}\\?from=`));

  await page.getByRole("link", { name: "עריכה" }).click();
  await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(new RegExp(`${meal}`));
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("link", { name: "→ מטבח · ארוחות" })).toBeVisible();

  await page.getByRole("link", { name: "עריכה" }).click();
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(new RegExp(`${meal}`));
  await expect(page.getByRole("heading", { name })).toBeVisible();
});

test("new project: ביטול leaves the form, so phone back does not reopen it", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.getByRole("link", { name: "+ פרויקט" }).click();
  await expect(page).toHaveURL(/\/projects\/new/);
  await page.getByLabel("שם הפרויקט").fill("טיוטה");
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/projects\/new/);
});
