import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function addExpense(page: Page, f: { amount: string; note: string; date: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByLabel("הערה (לא חובה)").fill(f.note);
  await page.getByLabel("תאריך", { exact: true }).fill(f.date);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
}

// Past months, one per test and per retry, so tests do not share numbers.
const year = (retry: number, n: number) => 2010 + n * 3 + retry;

test("add from a past month: the date is its last day and saving returns to that month", async ({ page }, testInfo) => {
  await signIn(page);
  const y = year(testInfo.retry, 0);
  await page.goto(`/expenses?month=${y}-11`);
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await expect(page).toHaveURL(new RegExp(`/expenses/new\\?month=${y}-11`));
  await expect(page.getByRole("button", { name: "30/11" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "היום" })).toHaveCount(0);
  await page.getByLabel("סכום (₪)").fill("40");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("השלמה מנובמבר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${y}-11$`));
  await expect(page.getByText("השלמה מנובמבר")).toBeVisible();
  await expect(page.getByTestId("month-total")).toHaveText("₪40");
  await expect(page.getByTestId("flash-toast")).toHaveText("נשמר · ₪40 בית");

  // The current month keeps היום / אתמול.
  await page.goto("/expenses");
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await expect(page.getByRole("button", { name: "אתמול" })).toBeVisible();
});

test("saving says where it went, delete can be undone", async ({ page }, testInfo) => {
  await signIn(page);
  const y = year(testInfo.retry, 1);
  await addExpense(page, { amount: "25", note: "פלאפל", date: `${y}-10-10` });
  // Saved in an older month than the one on screen: the toast links to it.
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toHaveText("נשמר באוקטובר ←");
  await toast.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${y}-10$`));
  await expect(page.getByText("פלאפל")).toBeVisible();

  // A reload does not show it again.
  await page.reload();
  await expect(page.getByTestId("flash-toast")).toHaveCount(0);

  // Edit within the month: says what was saved.
  await page.getByRole("link", { name: /פלאפל/ }).click();
  await page.getByLabel("סכום (₪)").fill("27");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("flash-toast")).toHaveText("נשמר · ₪27 בית");

  // Delete: no "can't undo" text, a toast with ביטול brings it back.
  await page.getByRole("link", { name: /פלאפל/ }).click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await expect(page.getByRole("alertdialog")).not.toContainText("אי אפשר לבטל");
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("flash-toast")).toContainText("ההוצאה נמחקה");
  await expect(page.getByText("פלאפל")).toHaveCount(0);
  await shot(page, "expense-deleted-undo");
  await page.getByTestId("flash-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByText("פלאפל")).toBeVisible();
  await expect(page.getByTestId("month-total")).toHaveText("₪27");
});

test("editing an expense has no payer to change and shows no name", async ({ page }, testInfo) => {
  await signIn(page, "partner@example.com");
  await signIn(page);
  const y = year(testInfo.retry, 2);
  await addExpense(page, { amount: "60", note: "חשמל", date: `${y}-04-04` });
  await page.goto(`/expenses?month=${y}-04`);
  await expect(page.getByRole("link", { name: /חשמל/ })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("· Test");
  await page.getByRole("link", { name: /חשמל/ }).click();
  await expect(page.getByRole("radio", { name: "Partner" })).toHaveCount(0);
  await expect(page.getByText("מי שילם")).toHaveCount(0);
  await page.getByLabel("סכום (₪)").fill("65");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("link", { name: /חשמל/ })).toContainText("₪65");
  await expect(page.getByRole("main")).not.toContainText("Partner");
});

test("editing an expense the other person deleted says so and can save it as new", async ({ page, context }, testInfo) => {
  await signIn(page);
  const y = year(testInfo.retry, 3);
  await addExpense(page, { amount: "25", note: "קפה", date: `${y}-06-06` });
  await page.goto(`/expenses?month=${y}-06`);
  await page.getByRole("link", { name: /קפה/ }).click();
  await page.getByLabel("סכום (₪)").fill("27");

  // The other phone deletes it meanwhile.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await other.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(other).toHaveURL(new RegExp(`/expenses\\?month=${y}-06$`));

  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("gone")).toContainText("ההוצאה נמחקה בינתיים");
  await expect(page.getByTestId("gone")).toBeInViewport();
  await expect(page.getByTestId("gone")).toBeFocused();
  await shot(page, "expense-gone");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("27");
  await page.getByRole("button", { name: "לשמור כהוצאה חדשה" }).click();
  await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${y}-06$`));
  await page.goto(`/expenses?month=${y}-06`);
  await expect(page.getByTestId("month-total")).toHaveText("₪27");

  // The other person's undo comes late: the new copy took the id, so nothing is added twice.
  await other.getByTestId("flash-toast").getByRole("button", { name: "ביטול" }).click();
  await other.waitForTimeout(500);
  await page.goto(`/expenses?month=${y}-06`);
  await expect(page.getByTestId("month-total")).toHaveText("₪27");
  await other.close();
});
