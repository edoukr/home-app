import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

async function addExpense(page: Page, f: { amount: string; category: string; note?: string; date?: string }) {
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(f.amount);
  await page.getByRole("radio", { name: f.category }).check();
  if (f.note) await page.getByLabel("הערה (לא חובה)").fill(f.note);
  if (f.date) await page.getByLabel("תאריך", { exact: true }).fill(f.date);
  await page.getByRole("button", { name: "שמירה" }).click();
  // Back to the screen it was opened from: the month screen, maybe of another month.
  await expect(page).toHaveURL(/\/expenses(\?month=[\d-]+)?$/);
}

test("add button opens the form, saving returns to the month screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByRole("link", { name: "+ הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses\/new$/);
  await page.getByLabel("סכום (₪)").fill("45.90");
  await page.getByRole("radio", { name: "מכולת" }).check();
  const note = `חלב ולחם ${uid()}`;
  await page.getByLabel("הערה (לא חובה)").fill(note);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.getByRole("heading", { name: "היום" })).toBeVisible();
});

test("shows an error for a bad amount and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("1.234");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("עד שתי ספרות");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("1.234");
});

test("an amount typed with ₪ is accepted", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("₪50");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?.*)?$/);
});

test("an amount that starts with a dot is accepted", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill(".5");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?.*)?$/);
});

test("shows a too-big message for a huge amount", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("99999999999");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("גדול מדי");
});

test("add form: a category is pre-selected, so an amount and one tap save", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await expect(page.locator('input[name="category"]:checked')).toHaveCount(1);
  await page.getByLabel("סכום (₪)").fill("12");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});

test("add form: today is shown once, the date chip has a readable label", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await expect(page.getByTestId("date-text")).toHaveCount(0);
  const chip = page.getByRole("button", { name: /תאריך אחר/ });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText("תאריך אחר");
  await expect(page.locator("main")).not.toContainText(/\p{Extended_Pictographic}/u);
});

test("a future date is refused with a clear message and the form is kept", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("300");
  await page.getByLabel("תאריך", { exact: true }).fill("2099-03-05");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toHaveText("התאריך בעתיד");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("300");
  await expect(page).toHaveURL(/\/expenses\/new$/);
});

test("budgets: a failed save scrolls the first error into view", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/budgets");
  await page.locator("main").getByLabel("מכולת").fill("abc");
  await page.getByRole("button", { name: "שמירה" }).click();
  const err = page.locator(".field-error").first();
  await expect(err).toBeFocused();
  await expect(err).toBeInViewport();
  await shot(page, "budget-error-in-view");
});

test("budgets: a huge amount says too big",async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/budgets");
  await page.locator("main").getByLabel("בית").fill("99999999");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("גדול מדי");
});

// A month in the past, so other tests (which use today) do not change the numbers.
test("month screen: totals, split, categories and list update; delete one", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "100", category: "מכולת", note: "סופר", date: "2020-03-10" });
  await addExpense(page, { amount: "50.50", category: "רכב", note: "דלק", date: "2020-03-11" });

  await page.goto("/expenses?month=2020-03");
  await expect(page.getByRole("heading", { name: "מרץ 2020", exact: true })).toBeVisible();
  await expect(page.getByTestId("month-total")).toHaveText("₪150.50");
  await expect(page.getByTestId("month-summary")).toHaveCount(0);
  await expect(page.getByText("מי שילם", { exact: true })).toHaveCount(0);
  await expect(page.locator(".cat-bars li")).toHaveText([/מכולת.*₪100/, /רכב.*₪50\.50/]);
  await expect(page.locator(".expense-row").first()).toContainText("רכב · Test");
  // the title is the note; it has its own direction (dir=auto) so mixed-direction notes keep their order
  await expect(page.locator(".expense-main strong[dir=auto]")).toHaveText(["דלק", "סופר"]);

  await page.getByRole("link", { name: /חודש קודם/ }).click();
  await expect(page.getByRole("heading", { name: "פברואר 2020", exact: true })).toBeVisible();
  await expect(page.getByText("אין הוצאות בחודש הזה")).toBeVisible();
  await page.getByRole("link", { name: /חודש הבא/ }).click();

  await page.getByRole("link", { name: /דלק/ }).click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await expect(page.getByTestId("flash-toast")).toContainText("ההוצאה נמחקה");

  await expect(page).toHaveURL(/\/expenses\?month=2020-03$/);
  await page.goto("/expenses?month=2020-03");
  await expect(page.getByTestId("month-total")).toHaveText("₪100");
  await expect(page.locator(".cat-bars li")).toHaveCount(1);
  await expect(page.getByText("דלק")).toHaveCount(0);
});

test("edit an expense", async ({ page }, testInfo) => {
  await signIn(page);
  // A retry gets its own month, so leftovers from the failed attempt do not count.
  const y = 2020 + testInfo.retry;
  await addExpense(page, { amount: "20", category: "בית", note: "נורה", date: `${y}-05-05` });
  await page.goto(`/expenses?month=${y}-05`);
  await page.getByRole("link", { name: /נורה/ }).click();
  await page.getByLabel("סכום (₪)").fill("25");
  await page.getByRole("button", { name: "שמירה" }).click();
  // Back to the month it was opened from.
  await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${y}-05$`));
  await page.goto(`/expenses?month=${y}-05`);
  await expect(page.getByTestId("month-total")).toHaveText("₪25");
});

test("edit shows agorot with two digits, like the row", async ({ page }, testInfo) => {
  await signIn(page);
  const y = 2020 + testInfo.retry;
  const note = `אגורות ${uid()}`;
  await addExpense(page, { amount: "212.4", category: "בית", note, date: `${y}-08-05` });
  await page.goto(`/expenses?month=${y}-08`);
  await page.getByRole("link", { name: new RegExp(note) }).click();
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("212.40");
});

test("edit: a change the other person saved meanwhile is kept", async ({ page, context }, testInfo) => {
  await signIn(page);
  const y = 2020 + testInfo.retry;
  const note = `גז ${uid()}`;
  await addExpense(page, { amount: "100", category: "בית", note, date: `${y}-06-05` });
  await page.goto(`/expenses?month=${y}-06`);
  await page.getByRole("link", { name: new RegExp(note) }).click();
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("100");
  const editUrl = page.url();
  // The other phone opened the same expense earlier and fixes the amount.
  const other = await context.newPage();
  await other.goto(editUrl);
  await other.getByLabel("סכום (₪)").fill("180");
  await other.getByRole("button", { name: "שמירה" }).click();
  await expect(other).toHaveURL(/\/expenses(\?[^/]*)?$/);
  // This phone still shows ₪100 and changes only the note.
  await page.getByLabel("הערה (לא חובה)").fill(`${note} בישול`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?[^/]*)?$/);
  await page.goto(`/expenses?month=${y}-06`);
  await expect(page.getByTestId("month-total")).toHaveText("₪180");
  await expect(page.getByText(`${note} בישול`)).toBeVisible();
  await shot(page, "expense-edit-kept");
});

test("add form: other payer, yesterday, and Israeli date text", async ({ page }) => {
  await signIn(page, "partner@example.com"); // makes the partner show up in `users`
  await signIn(page);
  await page.goto("/expenses/new");
  await expect(page.getByLabel("סכום (₪)")).toBeFocused();
  await expect(page.getByRole("radio", { name: "אני" })).toBeChecked();
  await expect(page.getByRole("button", { name: "היום" })).toHaveAttribute("aria-pressed", "true");

  await page.getByLabel("סכום (₪)").fill("33");
  await page.getByRole("radio", { name: "אוכל בחוץ" }).check();
  await page.getByRole("radio", { name: "Partner" }).check();
  await page.getByRole("button", { name: "אתמול" }).click();
  await expect(page.getByTestId("date-text")).toHaveCount(0);

  // A picked date is shown as DD/MM/YYYY, not in the phone's order.
  await page.getByLabel("תאריך", { exact: true }).fill("2020-12-03");
  await expect(page.getByTestId("date-text")).toHaveText("03/12/2020");
  await page.getByRole("button", { name: "אתמול" }).click();

  // Unique note: a retry, or other specs' rows that became "yesterday" at midnight, can share the list.
  const note = `פיצה ${uid()}`;
  await page.getByLabel("הערה (לא חובה)").fill(note);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  // On the 1st, yesterday is in the previous month: open that month.
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d);
  const today = fmt(new Date());
  const yesterday = fmt(new Date(Date.now() - 24 * 3600 * 1000));
  if (yesterday.slice(0, 7) !== today.slice(0, 7)) await page.goto(`/expenses?month=${yesterday.slice(0, 7)}`);
  const row = page.getByRole("link", { name: new RegExp(note) });
  await expect(row).toContainText("אוכל בחוץ · Partner");
  // Its day heading is "אתמול" (a long day continues under "אתמול (המשך)").
  await expect(page.getByRole("heading", { name: "אתמול", exact: true })).toBeVisible();
});

test("cancel returns to the month screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  // No sideways scroll on a phone (the hidden date input once made the page wider).
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});

test("cancel returns to where the form was opened from", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/expenses?from=%2F");
  await page.getByRole("link", { name: "+ הוצאה" }).first().click();
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/expenses/);
});

test("monthly budgets: bars, texts and the remaining line", async ({ page }, testInfo) => {
  await signIn(page);
  const y = 2020 + testInfo.retry;
  // Past month so other tests do not change the numbers; budgets are the same every month.
  await addExpense(page, { amount: "40", category: "מכולת", date: `${y}-07-05` });
  await addExpense(page, { amount: "150", category: "רכב", date: `${y}-07-06` });

  await page.goto("/expenses");
  await page.getByRole("button", { name: "תקציב", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets(\?.*)?$/);
  await page.getByLabel("מכולת").fill("100");
  await page.getByLabel("רכב").fill("100");
  await page.locator("main").getByLabel("בית").fill("abc");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("עד שתי ספרות");
  await page.locator("main").getByLabel("בית").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByTestId("flash-toast")).toHaveText("התקציב נשמר");
  await shot(page, "budgets-saved");
  // The running month says how the budget is going and compares with the same point last month.
  await expect(page.getByTestId("budget-line")).toHaveText(/^בתקציב: .* מתוך ₪200 · נשארו .*(ימים|יום אחד|היום האחרון)/);
  await shot(page, "expenses-budget-line");

  await page.goto(`/expenses?month=${y}-07`);
  const groceries = page.locator(".cat-bars li", { hasText: "מכולת" });
  const car = page.locator(".cat-bars li", { hasText: "רכב" });
  await expect(groceries).toContainText("₪40 מתוך ₪100");
  await expect(groceries).toHaveAttribute("data-over", "false");
  await expect(car).toContainText("חריגה של ₪50");
  await expect(car).toHaveAttribute("data-over", "true");
  await expect(car.locator(".cat-fill")).toHaveAttribute("style", /width:\s*100%/);
  await expect(groceries.locator(".cat-fill")).toHaveAttribute("style", /width:\s*40%/);
  // ₪190 spent of ₪200
  await expect(page.getByTestId("budget-line")).toHaveText("נשאר ₪10 מהתקציב");

  await addExpense(page, { amount: "20", category: "מכולת", date: `${y}-07-07` });
  await page.goto(`/expenses?month=${y}-07`);
  await expect(page.getByTestId("budget-line")).toHaveText("חריגה של ₪10");
  // Over budget is a rose wall, not a wavy underline.
  const line = page.getByTestId("budget-line");
  await expect(line).toHaveCSS("border-inline-start-width", "4px");
  await expect(line).not.toHaveCSS("text-decoration-style", "wavy");
  // The wall hugs the centered text, not the screen edge.
  const box = await line.boundingBox();
  const vw = page.viewportSize()!.width;
  expect(box!.width).toBeLessThan(vw * 0.8);
  expect(Math.abs(box!.x + box!.width / 2 - vw / 2)).toBeLessThan(4);
  await shot(page, "work-039-budget-saved-month");

  // The form shows what was saved.
  await page.goto("/expenses/budgets");
  await expect(page.getByLabel("מכולת")).toHaveValue("100");
  await expect(page.locator("main").getByLabel("בית")).toHaveValue("");

  // Clear the budgets so other tests see none.
  await page.getByLabel("מכולת").fill("");
  await page.getByLabel("רכב").fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.goto(`/expenses?month=${y}-07`);
  await expect(page.getByTestId("budget-line")).toHaveCount(0);
});

test("repeat expense: common category first and pre-selected, note picks the category", async ({ page }) => {
  await signIn(page);
  // "בילויים" is used by no other test, so 10 of them make it the most common even with shared history.
  for (let i = 0; i < 10; i++) await addExpense(page, { amount: "30", category: "בילויים", note: "קולנוע" });
  await addExpense(page, { amount: "12", category: "רכב", note: "חניון פנגו" });

  await page.goto("/expenses/new");
  await expect(page.locator(".chip").first()).toHaveText("בילויים");
  await expect(page.getByRole("radio", { name: "בילויים" })).toBeChecked();

  // A note seen before picks its category (until the user picks by hand).
  await page.getByLabel("הערה (לא חובה)").fill("חניון פנגו");
  await expect(page.getByRole("radio", { name: "רכב" })).toBeChecked();
  await shot(page, "expense-category-auto");
  // When the note stops matching, the guess goes back to the preselected category.
  await page.getByLabel("הערה (לא חובה)").fill("חניון פנגו 2");
  await expect(page.getByRole("radio", { name: "בילויים" })).toBeChecked();
  await page.getByLabel("הערה (לא חובה)").fill("חניון פנגו");
  await expect(page.getByRole("radio", { name: "רכב" })).toBeChecked();
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("חניון פנגו 2");
  await expect(page.getByRole("radio", { name: "בית" })).toBeChecked();

  // The common flow: only the amount, then save.
  await page.goto("/expenses/new");
  await expect(page.getByLabel("סכום (₪)")).toBeFocused();
  await page.getByLabel("סכום (₪)").fill("55");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.locator(".expense-row").first()).toContainText("בילויים");
  await expect(page.locator(".expense-row").first()).toContainText("₪55");
});

test("month screen: a long note stays on one line and project costs are noted as separate", async ({ page }) => {
  await signIn(page);
  await addExpense(page, { amount: "20", category: "מכולת", note: `הערה ${"ארוכה ".repeat(30)}` });
  const small = page.locator(".expense-main strong").first();
  const box = await small.boundingBox();
  expect(box!.height).toBeLessThan(30);

  await page.goto("/");
  const last = page.getByTestId("last-expense");
  await expect(last).toContainText("אחרונה:");
  const h = await last.evaluate((el) => el.getBoundingClientRect().height);
  expect(h).toBeLessThan(40);
});

test("budgets: start from the average of past months, one tap, save", async ({ page }) => {
  await signIn(page);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const monthsAgo = (back: number) =>
    new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 15)).toISOString().slice(0, 10);
  // "בריאות" is used by no other test: 120 last month, 200 and 100 in the two months before.
  // Three finished months of data, so the window is the full 3 whatever other tests added.
  await addExpense(page, { amount: "120", category: "בריאות", date: monthsAgo(1) });
  await addExpense(page, { amount: "200", category: "בריאות", date: monthsAgo(2) });
  await addExpense(page, { amount: "100", category: "בריאות", date: monthsAgo(3) });

  // With no budget the average (140, rounded to 150) is only a grey placeholder. Nothing is saved yet.
  await page.goto("/expenses/budgets");
  const health = page.getByLabel("בריאות");
  await expect(health).toHaveValue("");
  await expect(health).toHaveAttribute("placeholder", "150");
  await expect(page.locator("label", { hasText: "בריאות" }).getByTestId("budget-hint")).toHaveText("ממוצע ₪140 בחודש (3 חודשים) · חודש שעבר ₪120");
  await shot(page, "budgets-from-history");

  // Edit, then refill with the button.
  await health.fill("999");
  await page.getByRole("button", { name: "מלאו לפי הממוצע" }).click();
  await expect(health).toHaveValue("150");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // The budget shows on last month's screen.
  await page.goto(`/expenses?month=${monthsAgo(1).slice(0, 7)}`);
  await expect(page.locator(".cat-bars li", { hasText: "בריאות" })).toContainText("₪120 מתוך ₪150");

  // Saved budgets are not overwritten by averages. Clear them all for other tests
  // (other categories were filled from the data other tests added).
  await page.goto("/expenses/budgets");
  await expect(health).toHaveValue("150");
  for (const input of await page.locator("main .amount-box input").all()) await input.fill("");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?month=[\d-]+)?$/);

  // Reopening after clearing shows empty boxes; saving right away brings back no budgets.
  await page.goto("/expenses/budgets");
  await expect(health).toHaveValue("");
  await expect(health).toHaveAttribute("placeholder", "150");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?month=[\d-]+)?$/);
  await page.goto("/expenses/budgets");
  await expect(health).toHaveValue("");
});

test("a picked category survives a save error and is what gets saved", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByRole("radio", { name: "רכב" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toBeVisible();
  await expect(page.getByRole("radio", { name: "רכב" })).toBeChecked();
  await page.getByLabel("סכום (₪)").fill("15");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText("רכב").first()).toBeVisible();
});

test("a long English note shows its start in the row and keeps its direction in the form", async ({ page }) => {
  await signIn(page);
  const id = uid();
  const note = `Amazon order ${id}: USB-C cable, phone case and screen protector, extra long tail`;
  await addExpense(page, { amount: "37", category: "בית", note });
  const title = page.locator("strong[dir=auto]", { hasText: `Amazon order ${id}` }).first();
  await expect(title).toBeVisible();
  // The start of the text must sit inside the box (the end is the part that is cut).
  const startInside = await title.evaluate((el) => {
    const r = document.createRange();
    r.setStart(el.firstChild!, 0);
    r.setEnd(el.firstChild!, 1);
    const c = r.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return c.left >= b.left - 1 && c.right <= b.right + 1;
  });
  expect(startInside).toBe(true);
  await title.click();
  await expect(page.getByLabel("הערה (לא חובה)")).toHaveAttribute("dir", "auto");
});

test("a whole-word note does not guess the category of a hyphenated note", async ({ page }) => {
  await signIn(page);
  const word = `חנות${uid()}`;
  await addExpense(page, { amount: "30", category: "בריאות", note: `${word}-פארם` });
  await page.goto("/expenses/new");
  const before = await page.locator('input[name="category"]:checked').getAttribute("value");
  await page.getByLabel("הערה (לא חובה)").fill(word);
  await expect(page.locator('input[name="category"]:checked')).toHaveAttribute("value", before ?? "");
  await page.getByLabel("הערה (לא חובה)").fill(`${word}-`);
  await expect(page.getByRole("radio", { name: "בריאות" })).toBeChecked();
});

test("expense deleted on the other phone: the tap says so and stays in משרד", async ({ page, context }) => {
  await signIn(page);
  const note = `מחוקה ${uid()}`;
  await addExpense(page, { amount: "12", category: "מכולת", note });
  const other = await context.newPage();
  await other.goto("/expenses");
  await other.getByText(note).click();
  await other.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await expect(other).toHaveURL(/\/expenses/);
  await expect(other.getByText(note)).toHaveCount(0);

  await page.getByText(note).click();
  await expect(page.getByRole("heading", { name: "ההוצאה נמחקה", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/ההוצאה נמחקה/);
  await shot(page, "expense-deleted-tap");
  await page.getByTestId("expense-gone").getByRole("link").click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText(note)).toHaveCount(0);
});
