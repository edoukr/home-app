import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

/** YYYY-MM-15 of the month `back` months before now (Israel time). */
function monthsAgo(back: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 15));
  return d.toISOString().slice(0, 10);
}

async function addExpense(page: Page, f: { amount: string; category: string; date: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByRole("radio", { name: f.category }).check();
  await page.getByLabel("תאריך", { exact: true }).fill(f.date);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
}

test("trends: period buttons fit a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.goto("/expenses/trends?period=12");

  for (const name of ["3 חודשים", "6 חודשים", "12 חודשים", "השנה"]) {
    const box = (await page.getByRole("button", { name }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});

test("trends screen: periods, bars, month detail and categories", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "400", category: "מכולת", date: monthsAgo(2) });
  await addExpense(page, { amount: "200", category: "רכב", date: monthsAgo(2) });
  await addExpense(page, { amount: "300", category: "מכולת", date: monthsAgo(1) });
  await addExpense(page, { amount: "100", category: "בית", date: monthsAgo(1) });

  await page.goto("/expenses");
  await page.getByRole("button", { name: "מגמות", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/trends\?from=%2F$/);
  await expect(page.getByRole("button", { name: "מגמות", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Default is 6 months. The running month is last and marked partial.
  await expect(page.getByTestId("trend-bar")).toHaveCount(6);
  await expect(page.getByTestId("trend-bar").last()).toHaveAttribute("data-partial", "true");
  await expect(page.getByTestId("trend-bar").last().locator("small")).toHaveText("החודש");

  // 3 months: the two finished months are 600 and 400, so the average is 500.
  // Switching period is client state: no request, and the URL follows.
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/expenses/trends")) requests += 1;
  });
  await page.getByRole("button", { name: "3 חודשים" }).click();
  await expect(page).toHaveURL(/\/expenses\/trends\?period=3$/);
  await expect(page.getByTestId("trend-bar")).toHaveCount(3);
  await expect(page.getByTestId("trend-average")).toHaveText("₪500");
  await expect(page.getByTestId("trend-cat").first()).toContainText("מכולת");

  // The average line stays inside the chart and never touches the heading.
  const chartBox = (await page.locator(".trend-chart").boundingBox())!;
  const lineBox = (await page.locator(".trend-avg-line").boundingBox())!;
  expect(lineBox.y).toBeGreaterThanOrEqual(chartBox.y);
  expect(lineBox.y).toBeLessThanOrEqual(chartBox.y + chartBox.height);

  // Tapping the oldest bar shows its top categories and links to the month.
  await page.getByTestId("trend-bar").first().click();
  await expect(page).toHaveURL(/period=3&sel=\d{4}-\d{2}$/);
  expect(requests).toBe(0);
  const detail = page.getByTestId("trend-detail");
  await expect(detail).toContainText("מכולת");
  await expect(detail).toContainText("₪400");
  await expect(detail).toContainText("רכב");
  await shot(page, "expense-trends");
  // Each category row opens its expenses for the selected bar's month.
  const groceries = page.getByTestId("trend-cat").filter({ hasText: "מכולת" }).getByRole("link");
  await expect(groceries).toContainText("←");
  await expect(groceries).toHaveAttribute("href", /\/expenses\?month=\d{4}-\d{2}&cat=/);
  const oldCat =page.getByTestId("trend-cat").filter({ hasText: "רכב" }).getByRole("link");
  await oldCat.click();
  await expect(page).toHaveURL(/\/expenses\?month=\d{4}-\d{2}&cat=/);
  await page.goto("/expenses/trends?period=3");
  await page.getByTestId("trend-bar").first().click();
  const monthLink = detail.getByRole("link", { name: /לכל ההוצאות/ });
  expect((await monthLink.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await monthLink.click();
  await expect(page).toHaveURL(/\/expenses\?month=\d{4}-\d{2}$/);

  // Reloading a link shows the same selection.
  await page.goto("/expenses/trends?period=12");
  await expect(page.getByTestId("trend-bar")).toHaveCount(12);
  await page.goto("/expenses/trends?period=year");
  await expect(page.getByRole("button", { name: "השנה" })).toHaveAttribute("aria-current", "page");
  await page.goto("/expenses/trends?period=bogus");
  await expect(page.getByTestId("trend-bar")).toHaveCount(6);
});

test("trends: back from a month's expenses keeps the period and month from the URL", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/trends");
  await page.getByRole("button", { name: "3 חודשים" }).click();
  await page.getByTestId("trend-bar").first().click();
  const url = page.url();
  expect(url).toMatch(/period=3&sel=\d{4}-\d{2}$/);
  // The title is "<month> <year> · <total>". Other specs add expenses, so assert
  // only the month, derived from the URL, never the total.
  const [y, m] = url.slice(-7).split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 15)),
  );
  const heading = page.getByTestId("trend-detail").locator("h3");
  await expect(heading).toContainText(monthName);

  await page.getByRole("link", { name: /לכל ההוצאות/ }).click();
  await expect(page).toHaveURL(/\/expenses\?month=/);
  await page.goBack();

  await expect(page).toHaveURL(url);
  await expect(page.getByTestId("trend-bar")).toHaveCount(3);
  await expect(heading).toContainText(monthName);
});

// Last in the file: it adds money, and the screen test above asserts exact averages.
test("trends: category rows with thousands fit a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await addExpense(page, { amount: "2543.50", category: "מכולת", date: monthsAgo(1) });
  await addExpense(page, { amount: "1234.50", category: "רכב", date: monthsAgo(1) });
  await page.goto("/expenses/trends");
  await expect(page.getByTestId("trend-cat").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const arrow = (await page.locator(".trend-cat-link .cat-go").first().boundingBox())!;
  expect(arrow.x).toBeGreaterThanOrEqual(19);
});
