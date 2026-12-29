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
  await page.getByRole("link", { name: "+ הוצאה" }).click();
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
  await page.getByRole("link", { name: "+ הוצאה" }).click();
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
  await expect(page.getByRole("alertdialog")).toHaveCount(0); // one tap, no confirm
  await expect(page.getByTestId("flash-toast")).toContainText("ההוצאה נמחקה");
  await expect(page.getByText("פלאפל")).toHaveCount(0);
  await shot(page, "expense-deleted-undo");
  await page.getByTestId("flash-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByText("פלאפל")).toBeVisible();
  await expect(page.getByTestId("month-total")).toHaveText("₪27");
});

test("who paid can be changed when editing", async ({ page }, testInfo) => {
  await signIn(page, "partner@example.com"); // makes the partner show up in `users`
  await signIn(page);
  const y = year(testInfo.retry, 2);
  await addExpense(page, { amount: "60", note: "חשמל", date: `${y}-04-04` });
  await page.goto(`/expenses?month=${y}-04`);
  await expect(page.getByText("בית · Test")).toBeVisible();
  await page.getByRole("link", { name: /חשמל/ }).click();
  await expect(page.getByRole("radio", { name: "אני" })).toBeChecked();
  await page.getByRole("radio", { name: "Partner" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("בית · Partner")).toBeVisible();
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

test("a long mixed Hebrew/English note wraps instead of cutting the start of 60x60 (#1679)", async ({ page }, testInfo) => {
  await signIn(page);
  const y = year(testInfo.retry, 4);
  const note = `פרויקט: שיפוץ חדר אמבטיה · אריחים 60x60 ${y}`;
  await addExpense(page, { amount: "1150", note, date: `${y}-05-05` });
  await page.goto(`/expenses?month=${y}-05`);
  const title = page.getByText(note, { exact: true });
  await expect(title).toBeVisible();
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(false);
  expect(await title.evaluate((el) => getComputedStyle(el).whiteSpace)).not.toBe("nowrap");
});

test("on a past month, tapping החודש goes back to the current month", async ({ page }, testInfo) => {
  await signIn(page);
  const y = year(testInfo.retry, 9);
  await page.goto(`/expenses?month=${y}-02`);
  await expect(page.getByTestId("month-nav").getByRole("heading")).toContainText(String(y));
  await page.getByRole("button", { name: "החודש", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByTestId("month-nav").getByRole("heading")).not.toContainText(String(y));
});
