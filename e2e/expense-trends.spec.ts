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

test("trends screen: periods, bars, month detail and categories", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "400", category: "מכולת", date: monthsAgo(2) });
  await addExpense(page, { amount: "200", category: "רכב", date: monthsAgo(2) });
  await addExpense(page, { amount: "300", category: "מכולת", date: monthsAgo(1) });
  await addExpense(page, { amount: "100", category: "בית", date: monthsAgo(1) });

  await page.goto("/expenses");
  await page.getByRole("link", { name: "מגמות" }).click();
  await expect(page).toHaveURL(/\/expenses\/trends$/);
  await expect(page.getByRole("heading", { name: "מגמות" })).toBeVisible();

  // Default is 6 months. The running month is last and marked partial.
  await expect(page.getByTestId("trend-bar")).toHaveCount(6);
  await expect(page.getByTestId("trend-bar").last()).toHaveAttribute("data-partial", "true");

  // 3 months: the two finished months are 600 and 400, so the average is 500.
  await page.getByRole("link", { name: "3 חודשים" }).click();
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
  const detail = page.getByTestId("trend-detail");
  await expect(detail).toContainText("מכולת");
  await expect(detail).toContainText("₪400");
  await expect(detail).toContainText("רכב");
  await shot(page, "expense-trends");
  const monthLink = detail.getByRole("link", { name: /לכל ההוצאות/ });
  expect((await monthLink.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await monthLink.click();
  await expect(page).toHaveURL(/\/expenses\?month=\d{4}-\d{2}$/);

  await page.goto("/expenses/trends?period=year");
  await expect(page.getByRole("link", { name: "השנה" })).toHaveAttribute("aria-current", "page");
  await page.goto("/expenses/trends?period=bogus");
  await expect(page.getByTestId("trend-bar")).toHaveCount(6);
});
