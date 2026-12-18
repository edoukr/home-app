import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

async function add(page: Page, f: { amount: string; category: string; note: string; date: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByRole("radio", { name: f.category }).check();
  await page.getByLabel("הערה (לא חובה)").fill(f.note);
  await page.getByLabel("תאריך", { exact: true }).fill(f.date);
  await page.getByRole("button", { name: "שמירה" }).click();
  // Not /expenses/new: wait for the save to land, or the next goto cancels it.
  await expect(page).toHaveURL(/\/expenses(\?.*)?$/);
}

test("month screen: newest rows first, tappable categories, stable payer colors", async ({ page }, testInfo) => {
  const y = 2015 + testInfo.retry;
  const lamps = `נורות ${uid()}`;
  await signIn(page);
  const days = ["01", "02", "03", "04", "05", "06", "07"];
  for (const d of days) {
    const bills = d === "01" || d === "02";
    await add(page, {
      amount: bills ? "925" : "40",
      category: bills ? "חשבונות" : "מכולת",
      note: bills ? `חשבון ${d}` : `קניה ${d}`,
      date: `${y}-03-${d}`,
    });
  }
  // Only the partner paid in April.
  await signIn(page, "partner@example.com");
  await add(page, { amount: "60", category: "בית", note: lamps, date: `${y}-04-02` });
  await add(page, { amount: "10", category: "מכולת", note: "חלב", date: `${y}-03-08` });

  await page.goto(`/expenses?month=${y}-03`);
  // Order: total, then the newest rows, then categories, who paid, full list.
  const recent = page.getByTestId("recent-list").locator(".expense-row");
  await expect(recent).toHaveCount(3);
  await expect(page.getByTestId("share-bar")).toBeVisible();
  // The breakdown comes first: its first row is on screen without scrolling, above the recent list.
  const firstCat = (await page.locator(".cat-bars li").first().boundingBox())!;
  expect(firstCat.y).toBeLessThan(page.viewportSize()!.height);
  expect(firstCat.y).toBeLessThan((await recent.first().boundingBox())!.y);
  // Older rows hide behind "עוד".
  const more = page.getByTestId("more-recent");
  await expect(more.locator(".expense-row").first()).toBeHidden();
  await more.locator("summary").click();
  await expect(more.locator(".expense-row").first()).toBeVisible();
  await expect(recent.first()).toContainText("חלב");
  await expect(recent.first().locator("strong").first()).toHaveText("חלב");
  await expect(recent.first().locator("small")).toHaveText(/^מכולת · .+/);
  const order = await page.locator("main h2.section-title").allTextContents();
  expect(order).toEqual(["לפי קטגוריה", "אחרונות"]);
  // No row hides under the add button when scrolled to the end.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = await page.locator(".expense-row").last().boundingBox();
  const fab = await page.getByTestId("bottom-action").boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(fab!.y);

  // All categories are listed, no folded "אחר" row.
  // Other tests may leave budgets, which add rows with no spend: check ours lead, in order.
  const cats = page.locator(".cat-bars li");
  await expect(cats.nth(0)).toContainText("חשבונות");
  await expect(cats.nth(1)).toContainText("מכולת");
  await expect(cats.filter({ hasText: /^אחר/ })).toHaveCount(0);
  await expect(page.locator(".cat-bars li").first()).toContainText("←");

  // One tap on a category: only its rows, with a way back.
  await page.locator(".cat-link", { hasText: "חשבונות" }).click();
  await expect(page).toHaveURL(new RegExp(`month=${y}-03&cat=`));
  await expect(page.getByTestId("cat-title")).toHaveText("חשבונות · ₪1,850");
  await expect(page.locator(".expense-row")).toHaveCount(2);
  // The note is the row title; the category is not repeated, only who paid.
  await expect(page.locator(".expense-main strong").filter({ hasText: /^חשבונות$/ })).toHaveCount(0);
  await expect(page.locator(".expense-row").first()).toContainText("חשבון 02");
  await expect(page.locator(".expense-row").first().locator("small")).toHaveText("Test");
  await expect(page.getByText("קניה 03")).toHaveCount(0);
  await shot(page, "month-category");
  await page.getByTestId("cat-clear").click();
  await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${y}-03$`));
  await expect(page.getByTestId("cat-title")).toHaveCount(0);
  // Opening a row from the filtered list comes back to the filtered list.
  await page.locator(".cat-link", { hasText: "חשבונות" }).click();
  await page.getByRole("link", { name: /חשבון 01/ }).click();
  await page.getByRole("link", { name: /^→/ }).first().click();
  await expect(page.getByTestId("cat-title")).toBeVisible();

  // No "who paid" section (rule 4); the month switch sits under the tabs, not in the band.
  await page.goto(`/expenses?month=${y}-03`);
  await expect(page.getByText("מי שילם", { exact: true })).toHaveCount(0);
  await expect(page.locator(".split-legend")).toHaveCount(0);
  await expect(page.locator(".room-header .month-nav")).toHaveCount(0);
  const tabs = (await page.locator(".room-tabs").boundingBox())!;
  const nav = (await page.getByTestId("month-nav").boundingBox())!;
  expect(nav.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
  const head = (await page.getByTestId("month-head").boundingBox())!;
  const total = (await page.getByTestId("month-total").boundingBox())!;
  expect(total.y).toBeGreaterThanOrEqual(nav.y + nav.height);
  expect(total.y + total.height).toBeLessThanOrEqual(head.y + head.height + 1);
  // The band is the same height as on the other office tabs: the tabs do not jump.
  const monthBand = Math.round((await page.locator(".room-header").boundingBox())!.height);
  const monthTabsY = Math.round((await page.locator(".room-tabs").boundingBox())!.y);
  await page.getByRole("button", { name: "מגמות", exact: true }).click();
  await expect(page.getByRole("button", { name: "מגמות", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  expect(Math.round((await page.locator(".room-header").boundingBox())!.height)).toBe(monthBand);
  expect(Math.round((await page.locator(".room-tabs").boundingBox())!.y)).toBe(monthTabsY);
  await page.goBack();
  await expect(page.getByTestId("month-head")).toBeVisible();
  await shot(page, "month-screen");
  await page.goto(`/expenses?month=${y}-04`);
  // Own row only: the month total also counts rows other specs add to the shared store.
  const lampRow = page.locator(".expense-row", { hasText: lamps });
  await expect(lampRow).toHaveCount(1);
  await expect(lampRow).toContainText("₪60");
});

test("month screen: a day split between recent and the rest keeps a date heading", async ({ page }, testInfo) => {
  const y = 2005 + testInfo.retry;
  await signIn(page);
  for (let i = 1; i <= 6; i++) {
    await add(page, { amount: "10", category: "מכולת", note: `יום עמוס ${i}`, date: `${y}-03-10` });
  }
  await page.goto(`/expenses?month=${y}-03`);
  await expect(page.getByTestId("recent-list").locator(".day-title")).toHaveCount(1);
  const rest = page.locator(".day-title", { hasText: "(המשך)" });
  await expect(rest).toHaveCount(1);
  await expect(rest).toContainText("10");
});
