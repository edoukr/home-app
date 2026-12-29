import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

/** YYYY-MM-01 of the month `back` months before now (Israel time). */
function monthStart(back: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1));
  return d.toISOString().slice(0, 10);
}

async function addBill(page: Page, f: { amount: string; note: string; date: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByLabel("הערה (לא חובה)").fill(f.note);
  await page.getByRole("radio", { name: "חשבונות" }).check();
  await page.getByLabel("תאריך", { exact: true }).fill(f.date);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
}

async function removeBills(page: Page, month: string) {
  const rows = page.locator("a.expense-row", { hasText: "חשבונות" });
  for (;;) {
    await page.goto(`/expenses?month=${month}`);
    if ((await rows.count()) === 0) return;
    await rows.first().click();
    await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
    await expect(page).toHaveURL(/\/expenses(\?month=.*)?$/);
  }
}

test("bills: what came this month, what is missing, compared to last month", async ({ page }) => {
  await signIn(page);
  await addBill(page, { amount: "380", note: "חשמל", date: monthStart(1) });
  await addBill(page, { amount: "420", note: "חשמל", date: monthStart(0) });
  await addBill(page, { amount: "95", note: "חשבון גז", date: monthStart(1) });

  await page.goto("/expenses");
  await page.getByRole("button", { name: "חשבונות", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/bills\?from=%2F$/);

  const rows = page.getByTestId("bill-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-status", "missing");
  await expect(rows.nth(0)).toContainText("גז");
  await expect(rows.nth(0)).toContainText("עוד לא הגיע");
  await expect(rows.nth(1)).toContainText("₪420");
  await expect(rows.nth(1)).toContainText("חודש שעבר ₪380");
  await expect(rows.nth(1)).toContainText("+₪40 (+11%)");
  // The small line is information: it wraps, it is never cut with an ellipsis.
  const small = rows.nth(1).locator("small");
  await expect(small).toHaveCSS("white-space", "normal");
  await expect(small).toHaveCSS("text-overflow", "clip");
  await shot(page, "bills");

  // A bill that came opens its expense.
  await rows.nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/expenses\/[^/]+/);

  // Leave the shared data as it was: other tests count this month's totals.
  for (const back of [0, 1]) await removeBills(page, monthStart(back).slice(0, 7));
});

test("bills: the toast and undo show on the bills tab, and not later on the month screen", async ({ page }) => {
  await signIn(page);
  await addBill(page, { amount: "610", note: "ארנונה", date: monthStart(0) });

  await page.goto("/expenses/bills");
  const row = page.getByTestId("bill-row").filter({ hasText: "ארנונה" });
  await row.getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();

  await expect(page).toHaveURL(/\/expenses\/bills/);
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toContainText("ההוצאה נמחקה");
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("bill-row").filter({ hasText: "ארנונה" })).toHaveCount(1);

  // Seen once: the month screen shows nothing stale.
  await page.goto("/expenses");
  await expect(page.getByTestId("flash-toast")).toHaveCount(0);
  await removeBills(page, monthStart(0).slice(0, 7));
});
