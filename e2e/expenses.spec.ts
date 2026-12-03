import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

async function addExpense(page: Page, f: { amount: string; category: string; note?: string; date?: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByRole("radio", { name: f.category }).check();
  if (f.note) await page.getByLabel("הערה (לא חובה)").fill(f.note);
  if (f.date) await page.getByLabel("תאריך").fill(f.date);
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
}

test("add button opens the form, saving returns to the month screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses\/new$/);
  await page.getByLabel("סכום (₪)").fill("45.90");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("חלב ולחם");
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText("חלב ולחם · Test")).toBeVisible();
  await expect(page.getByRole("heading", { name: "היום" })).toBeVisible();
});

test("shows an error for a bad amount and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("1.234");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await expect(page.locator(".field-error")).toContainText("עד שתי ספרות");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("1.234");
});

// A month in the past, so other tests (which use today) do not change the numbers.
test("month screen: totals, split, categories and list update; delete one", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "100", category: "מכולת", note: "סופר", date: "2020-03-10" });
  await addExpense(page, { amount: "50.50", category: "רכב", note: "דלק", date: "2020-03-11" });

  await page.goto("/expenses?month=2020-03");
  await expect(page.getByRole("heading", { name: "מרץ 2020", exact: true })).toBeVisible();
  await expect(page.getByTestId("month-total")).toHaveText("₪150.50");
  await expect(page.getByTestId("month-summary")).toHaveText("2 הוצאות החודש");
  await expect(page.getByText("Test ₪150.50")).toBeVisible();
  await expect(page.locator(".cat-bars li")).toHaveText([/מכולת.*₪100/, /רכב.*₪50\.50/]);
  await expect(page.locator(".expense-row").first()).toContainText("דלק · Test");

  await page.getByRole("link", { name: /חודש קודם/ }).click();
  await expect(page.getByRole("heading", { name: "פברואר 2020", exact: true })).toBeVisible();
  await expect(page.getByText("אין הוצאות בחודש הזה")).toBeVisible();
  await page.getByRole("link", { name: /חודש הבא/ }).click();

  await page.getByRole("link", { name: /דלק/ }).click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await page.goto("/expenses?month=2020-03");
  await expect(page.getByTestId("month-total")).toHaveText("₪100");
  await expect(page.locator(".cat-bars li")).toHaveCount(1);
  await expect(page.getByText("דלק")).toHaveCount(0);
});

test("edit an expense", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "20", category: "בית", note: "נורה", date: "2020-05-05" });
  await page.goto("/expenses?month=2020-05");
  await page.getByRole("link", { name: /נורה/ }).click();
  await page.getByLabel("סכום (₪)").fill("25");
  await page.getByRole("button", { name: "שמירת הוצאה" }).click();
  await page.goto("/expenses?month=2020-05");
  await expect(page.getByTestId("month-total")).toHaveText("₪25");
});
