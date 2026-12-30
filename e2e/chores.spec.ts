import { expect, test, type Page } from "@playwright/test";
import { hydrateOnGoto, pickCategory, shot, signIn, openAdd, uid, fillNeed } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

// The server clock is pinned to Wednesday 2026-12-02 12:00 (see playwright.config.ts).

async function addStore(page: Page, name: string, senders = "") {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("radio", { name: "חנות", exact: true }).check();
  if (senders) await page.getByLabel("שולחי חשבוניות במייל").fill(senders);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function addLowItem(page: Page, name: string, store: string) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await fillNeed(page, "1");
  await page.getByRole("group", { name: "איפה קונים (לא חובה)" }).getByRole("radio", { name: store }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
}

async function setOrderDay(page: Page, day: string) {
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: "הזמנת סופר" }).getByRole("link").click();
  // The order chore starts on Monday; the days are checkboxes now, so only the wanted day stays on.
  // Idempotent: a failed first attempt may have left another day on, so clear every other day.
  for (const other of ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"]) {
    if (other !== day) await page.getByRole("checkbox", { name: other, exact: true }).uncheck();
  }
  await page.getByRole("checkbox", { name: day, exact: true }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
}

async function remove(page: Page, path: string, link: string, button: string) {
  await page.goto(path);
  const target = page.getByRole("link", { name: link }).first();
  if ((await target.count()) === 0) return;
  await target.click();
  await page.getByRole("button", { name: button }).click();
  // Pantry items and meals delete at once (with an undo toast); the rest still ask.
  if (button !== "מחיקת פריט" && button !== "מחיקת הארוחה") await page.getByRole("button", { name: "כן, למחוק" }).click();
  // Leaving the deleted page takes a moment (back or replace): don't navigate away in the middle of it.
  await page.waitForURL((u) => !/^\/(inventory|meals)\/[^/]+$/.test(u.pathname));
}

// Chore ticks are shared state: another spec, or the first attempt, may have left some done.
async function untickAll(page: Page) {
  await page.goto("/chores/all");
  const done = page.locator('[aria-pressed="true"]').filter({ hasText: "✓" });
  for (let guard = 0; guard < 40 && (await done.count()) > 0; guard++) {
    const reset = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
    await done.first().click();
    await reset;
    await page.reload();
  }
  await expect(done).toHaveCount(0);
}

test("chores: ticking cards in turn never moves a card", async ({ page }) => {
  await signIn(page);
  await untickAll(page);
  await page.goto("/chores");
  const names = page.locator('[data-testid="chore-card"] .chore-name');
  await expect(names).toHaveCount(3);
  const before = await names.allTextContents();
  for (const i of [0, 1, 2]) {
    const btn = page.getByRole("button", { name: `סימון כבוצע: ${before[i]}` });
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    await page.waitForLoadState("networkidle");
    expect(await names.allTextContents()).toEqual(before);
  }
});

test("chores: see 3 cards, done, undo, finish all, add, edit and delete", async ({ page }) => {
  await signIn(page);
  await untickAll(page);

  // The שירות room on the floor plan shows today's progress and links to the chores.
  await page.goto("/");
  await expect(page.locator("main[aria-busy='true']")).toHaveCount(0);
  await expect(page.locator(".room-service")).not.toContainText("מתוך");
  await expect(page.locator(".room-service")).toHaveAttribute("href", "/chores");

  await page.goto("/chores");
  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  // The title is just "היום": no full date line, no done dots, and the week is closed.
  await expect(page.getByTestId("day-title")).toHaveText("היום");
  await expect(page.getByText("2 בדצמבר")).toHaveCount(0);
  await expect(page.locator(".week-day")).toHaveCount(0);
  await expect(page.getByTestId("pause-link")).toHaveCount(0);
  const cards = page.getByTestId("chore-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("כלים");
  await expect(page.getByRole("link", { name: /עוד \d+ ←/ })).toBeVisible();
  // "שבוע ▾" opens one row of 7 days, today is selected, and nothing says "overdue".
  await page.getByTestId("week-toggle").click();
  await expect(page.locator(".week-day")).toHaveCount(7);
  await expect(page.locator('.week-day[data-today="true"][data-selected="true"]')).toHaveCount(1);
  await expect(page.getByTestId("day-title")).toHaveText("היום");
  await expect(page.getByTestId("to-today")).toHaveCount(0);
  await expect(page.getByText("באיחור")).toHaveCount(0);
  await page.getByTestId("week-toggle").click();
  await expect(page.locator(".week-day")).toHaveCount(0);
  const box = await cards.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(72);
  const button = page.getByRole("button", { name: "סימון כבוצע: כלים" });
  const buttonBox = await button.boundingBox();
  expect(buttonBox!.width).toBeGreaterThanOrEqual(52);
  await expect(page.getByText(/מתוך 3|ביחד/)).toHaveCount(0);

  // Done shows the toast; undo brings it back.
  await button.click();
  await shot(page, "chores-today");
  await expect(page.getByRole("status")).toContainText("כלים ✓");
  // The toast never covers a tap target: the last done button scrolls above it.
  const lastDone = page.locator(".chore-done").last();
  await lastDone.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastBox = await lastDone.boundingBox();
  const toastBox = await page.getByRole("status").boundingBox();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(toastBox!.y);
  // The next card to tap is scrolled above the toast on its own (no manual scroll).
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "סימון כבוצע: כלים" }).click(); // untick
  await page.getByRole("button", { name: "סימון כבוצע: כלים" }).click(); // tick, new toast
  await expect(page.getByRole("status")).toContainText("כלים ✓");
  await expect.poll(async () => {
    const third = await cards.nth(2).boundingBox();
    const t = await page.getByRole("status").boundingBox();
    return third!.y + third!.height <= t!.y;
  }).toBe(true);
  // The toast stays (no timeout) until closed.
  await page.waitForTimeout(6_000);
  await expect(page.getByRole("status")).toContainText("כלים ✓");
  await page.getByRole("button", { name: "סגירה" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  // Untick via the card, then tick again to bring back the toast and use בטל.
  await button.click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: כלים" })).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await page.getByRole("button", { name: "בטל" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: כלים" })).toBeEnabled();

  // Finish all 3.
  for (const name of ["כלים", "ניגוב משטחים", "זבל ומחזור"]) {
    await page.getByRole("button", { name: `סימון כבוצע: ${name}` }).click();
    await expect(page.getByRole("button", { name: `סימון כבוצע: ${name}` })).toHaveAttribute("aria-pressed", "true");
  }
  // More chores are due, so it does not claim the house is clean.
  // The ticked cards speak for themselves: no second "done" line, no repeated list.
  await expect(page.getByTestId("chore-clear")).toHaveCount(0);
  await expect(page.getByTestId("day-log")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /עוד \d+ ←/ })).toBeVisible();
  await expect(cards).toHaveCount(3);
  // One optional bonus chore.
  await expect(page.getByRole("button", { name: "סימון כבוצע: כביסה" })).toBeVisible();
  await shot(page, "chores-clear");

  // Reload keeps the same 3 done cards.
  await page.reload();
  await expect(cards).toHaveCount(3);
  await expect(page.getByTestId("day-log")).toHaveCount(0);

  // A checked chore can be unticked later (after the toast is gone), and it stays unticked.
  await page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" })).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" })).toHaveAttribute("aria-pressed", "true");

  // All of today's cards are done: the room says so.
  await page.goto("/");
  await expect(page.locator("main[aria-busy='true']")).toHaveCount(0);
  await expect(page.locator(".room-service")).not.toContainText("מתוך");

  // All chores: grouped, add one.
  await page.goto("/chores");
  await page.getByRole("button", { name: "כל המטלות", exact: true }).click();
  await expect(page).toHaveURL(/\/chores\/all\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "כל יום-יומיים" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "פעם בכמה זמן" })).toBeVisible();
  // Every group title is true for its rows: "כמה פעמים בשבוע" holds 3-6 days, nothing longer.
  await expect(page.getByRole("heading", { name: "כל שבוע", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "כמה פעמים בשבוע" })).toBeVisible();
  const rows = page.getByTestId("chore-row");
  const base = await rows.count();
  const u = uid();
  // The circles of the chores done today show as done.
  expect(await page.locator('.chore-done-small[aria-pressed="true"]').count()).toBeGreaterThanOrEqual(3);
  // Dark mode: the ✓ is ink-colored (light), not the navy paint color that vanishes on the page.
  await page.emulateMedia({ colorScheme: "dark" });
  const done = page.locator('.chore-done-small[aria-pressed="true"]').first();
  // The color has a short transition after the scheme flips: wait for it to settle.
  await expect
    .poll(() => done.evaluate((el) => getComputedStyle(el).color === getComputedStyle(document.body).backgroundColor))
    .toBe(false);
  await page.emulateMedia({ colorScheme: "light" });
  await shot(page, "chores-all");

  await page.getByRole("link", { name: "+ מטלה" }).click();
  await page.getByLabel("שם המטלה").fill(`מדיח כלים ${u}`);
  // One row of chips; the days box and the size question are not there.
  await expect(page.getByLabel("כל כמה ימים")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "קטנה" })).toHaveCount(0);
  await expect(page.getByLabel("דקות (לא חובה)")).toHaveCount(0);
  // The new form is name, how often and save: no "big task" chip.
  await expect(page.getByLabel("משימה גדולה")).toHaveCount(0);
  await page.getByRole("button", { name: "אחר..." }).click();
  await expect(page.getByLabel("כל כמה ימים")).toBeFocused();
  await page.getByLabel("כל כמה ימים").fill("3");
  await shot(page, "chores-new");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(rows).toHaveCount(base + 1);
  await expect(rows.filter({ hasText: u })).toContainText("כל 3 ימים");

  // Name and one tap is enough.
  await page.getByRole("link", { name: "+ מטלה" }).click();
  await page.getByLabel("שם המטלה").fill(`להשקות עציצים ${u}`);
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(rows.filter({ hasText: `להשקות עציצים ${u}` })).toContainText("כל שבוע");
  await expect(rows).toHaveCount(base + 2);

  // "כל שבוע" is picked from the start. "אחר..." with nothing typed asks to pick; a bad number says so. Nothing is saved.
  await page.getByRole("link", { name: "+ מטלה" }).click();
  await expect(page.getByRole("button", { name: "כל שבוע", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("שם המטלה").fill("בדיקה");
  await page.getByRole("button", { name: "אחר..." }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toHaveText("בוחרים כל כמה זמן");
  await page.getByLabel("כל כמה ימים").fill("0");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר ימים");
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(rows).toHaveCount(base + 2);

  // Edit keeps the big-task toggle: an old heavy chore shows it on.
  await page.getByTestId("chore-row").filter({ hasText: "שואב אבק" }).getByRole("link").click();
  await expect(page.getByLabel("משימה גדולה")).toBeChecked();
  await expect(page.getByText("לא יותר ממשימה גדולה אחת ביום")).toBeVisible();
  // The hint sits on its own line under the chip, 4px below it.
  const chipBox = await page.locator("label.chip", { hasText: "משימה גדולה" }).boundingBox();
  const hintBox = await page.getByText("לא יותר ממשימה גדולה אחת ביום").boundingBox();
  expect(hintBox!.y - (chipBox!.y + chipBox!.height)).toBeGreaterThanOrEqual(4);
  await page.getByRole("link", { name: "ביטול" }).click();

  // Delete the extra one. The other phone deletes it first: saving a rename says so, instead of looking saved.
  await rows.filter({ hasText: `להשקות עציצים ${u}` }).getByRole("link").click();
  await page.getByLabel("שם המטלה").fill(`להשקות עציצים בבוקר ${u}`);
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקת מטלה" }).click();
  await other.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(other).toHaveURL(/\/chores\/all$/);
  await other.close();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toHaveText("המטלה נמחקה בינתיים");
  await page.goto("/chores/all");
  await expect(rows).toHaveCount(base + 1);

  // Edit, then delete (only inside edit, at the bottom). Save and delete return to the list.
  await rows.filter({ hasText: u }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "עריכת מטלה" })).toBeVisible();
  // The service room is rose, like the other chores screens.
  await expect(page.locator(".room-header")).toHaveAttribute("data-paint", "rose");
  // A non-preset interval opens on "אחר...", but nothing is focused: no keyboard over the form.
  await expect(page.getByLabel("כל כמה ימים")).toHaveValue("3");
  await expect(page.getByLabel("כל כמה ימים")).not.toBeFocused();
  await page.getByLabel("שם המטלה").fill(`מדיחה ${u}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(rows.filter({ hasText: u })).toHaveCount(1);

  await rows.filter({ hasText: u }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(rows.filter({ hasText: u })).toHaveCount(0);
  await expect(rows).toHaveCount(base);
});

test("chores: order day card shows the list, then saves one expense per store", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const shop =`שופרסל ${id}`;
  const mail = `אונליין ${id}`;
  const rice = `אורז ${id}`;
  const soap = `סבון ${id}`;
  try {
    // The pinned day is Wednesday: the card is not there, then it is once the order day is set to Wednesday.
    await setOrderDay(page, "שני");
    await page.goto("/chores");
    await expect(page.getByTestId("order-card")).toHaveCount(0);

    await addStore(page, shop);
    await addStore(page, mail, "@shop-mail.example.com");
    await addLowItem(page, rice, shop);
    await addLowItem(page, soap, mail);
    await setOrderDay(page, "רביעי");

    await page.goto("/chores");
    const card = page.getByTestId("order-card");
    await expect(card).toContainText(/\d+ מוצרים ברשימה/);
    await expect(card).toHaveCSS("background-color", "rgb(255, 212, 71)");
    await expect(card).toHaveCSS("background-image", "none");

    // The list opens (a room tab: no back link), and the browser's back returns to the chores screen.
    await card.getByRole("link", { name: "לרשימה ←" }).click();
    await expect(page).toHaveURL(/\/inventory\/shopping/);
    await expect(page.getByRole("checkbox", { name: rice })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/chores$/);

    // After ordering: one amount per store. A bad amount saves nothing.
    await page.getByRole("button", { name: "סימון כבוצע: הזמנת סופר" }).click();
    const sheet = page.getByTestId("order-sheet");
    await expect(sheet).toContainText("הוזמן? נרשום את ההוצאה");
    await expect(sheet.getByText("המייל מהחנות ירשום לבד")).toHaveCount(1);
    await sheet.getByLabel(`${shop} (₪)`).fill("abc");
    await sheet.getByRole("button", { name: "שמירה" }).click();
    await expect(sheet.locator(".field-error")).toContainText("הסכום");
    // The typed text stays so one digit can be fixed.
    await expect(sheet.getByLabel(`${shop} (₪)`)).toHaveValue("abc");
    await sheet.getByLabel(`${shop} (₪)`).fill("1234.50");
    await shot(page, "chores-order");
    await sheet.getByRole("button", { name: "שמירה" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await expect(sheet).toHaveCount(0);

    // Still done after a reload, and the expense is there for the store that was paid.
    await page.reload();
    await expect(page.getByTestId("order-card")).toHaveAttribute("data-done", "true");
    await page.goto("/expenses?month=2026-12");
    const expense = page.getByRole("link", { name: /₪1,234\.50/ }).filter({ hasText: `${shop}: ${rice}` });
    await expect(expense).toBeVisible();
    await expect(expense).toContainText("מכולת");
    await expect(page.getByRole("link", { name: /₪/ }).filter({ hasText: `${mail}: ${soap}` })).toHaveCount(0);

    // Done shows once: on the card, not again under "נעשה היום". Tapping the ✓ undoes it and removes
    // its expense, so ordering again cannot double it.
    await page.goto("/chores");
    await expect(page.getByTestId("day-log").filter({ hasText: "הזמנת סופר" })).toHaveCount(0);
    // The undo is optimistic: wait for the server to finish before reading the expenses.
    const undone = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores"));
    await page.getByRole("button", { name: "סימון כבוצע: הזמנת סופר" }).click();
    await undone;
    await expect(page.getByTestId("order-card")).toHaveAttribute("data-done", "false");
    await page.goto("/expenses?month=2026-12");
    await expect(page.getByRole("link", { name: /₪/ }).filter({ hasText: `${shop}: ${rice}` })).toHaveCount(0);
  } finally {
    await setOrderDay(page, "שני");
    await remove(page, "/inventory", rice, "מחיקת פריט");
    await remove(page, "/inventory", soap, "מחיקת פריט");
    await remove(page, "/settings/stores", shop, "מחיקת מקום קנייה");
    await remove(page, "/settings/stores", mail, "מחיקת מקום קנייה");
  }
});

// Same file as the chores test: both read the pinned day, so they must not run side by side.
test("meal tasks: house prep shows in שירות on its day, ticks both ways, and the cost becomes an expense", async ({ page }) => {
  await signIn(page);

  // A meal on Thursday 03/12/2026. The server clock is Wednesday, so "a day before" is today.
  // By the real clock the meal is over, so the cost field is there.
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill("ארוחת שבת");
  // It starts in the future, so the prep and house sections are open; the date moves to 03/12/2026 below.
  await page.getByLabel("תאריך", { exact: true }).fill("03/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: "ארוחת שבת" })).toBeVisible();

  // A dish gets its prep line in one tap, and the house defaults come in one tap.
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("חומוס");
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes").getByRole("heading", { name: "חומוס" })).toBeVisible();
  await page.getByRole("button", { name: "הכנה למנה חומוס" }).click();
  await expect(page.getByTestId("tasks-prep")).toContainText("חומוס");
  // The dish already has its prep, so its chip and the label are gone.
  await expect(page.getByRole("button", { name: "הכנה למנה חומוס" })).toHaveCount(0);
  await expect(page.getByText("הכנה למנה:")).toHaveCount(0);
  await page.getByRole("button", { name: /הוספת משימות הבית הרגילות/ }).click();
  await expect(page.getByTestId("tasks-house").getByRole("listitem")).toHaveCount(4);
  // All four are on the meal: the button and its line are gone.
  await expect(page.getByRole("button", { name: /הוספת משימות הבית הרגילות/ })).toHaveCount(0);
  await expect(page.getByTestId("tasks-house")).toContainText("שירותים");

  // Move the meal to Thursday 03/12/2026: the server clock is Wednesday, so "a day before" is today.
  await page.getByRole("link", { name: "עריכה ←" }).click();
  await page.getByLabel("תאריך", { exact: true }).fill("03/12/2026");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: "כמה עלתה" })).toBeVisible();
  // It is over by the real clock: no prep or house sections on the page.
  await expect(page.getByTestId("tasks-house")).toHaveCount(0);
  await expect(page.getByTestId("tasks-prep")).toHaveCount(0);

  // In שירות the two day-before tasks come first, with the meal name on the card.
  await page.goto("/chores");
  const cards = page.getByTestId("chore-card");
  // The chores with the same names are not offered a second time.
  await expect(page.getByRole("button", { name: "סימון כבוצע: שירותים" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "סימון כבוצע: שואב אבק" })).toHaveCount(1);
  await expect(cards.nth(0)).toContainText("שירותים");
  await expect(cards.nth(0)).toContainText("ארוחת שבת");
  await expect(cards.nth(1)).toContainText("שואב אבק");
  await expect(cards.nth(1)).toContainText("ארוחת שבת");
  await shot(page, "meal-chores");

  // Tick a card, then untick it.
  await page.getByRole("button", { name: "סימון כבוצע: שירותים" }).click();
  await expect(cards.nth(0)).toHaveAttribute("data-done", "true");
  await page.getByRole("button", { name: "סימון כבוצע: שירותים" }).click();
  await expect(cards.nth(0)).toHaveAttribute("data-done", "false");

  // After the meal: one amount makes an expense, and the row on the tab shows it.
  await page.goto("/meals");
  await page.getByRole("link", { name: /ארוחת שבת/ }).click();
  await page.getByLabel("כמה עלתה הארוחה (₪)").fill("abc");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("סכום");
  await expect(page.getByLabel("כמה עלתה הארוחה (₪)")).toHaveValue("abc");
  await page.getByLabel("כמה עלתה הארוחה (₪)").fill("450");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("meal-cost")).toHaveText("עלתה ₪450");
  await shot(page, "meal-cost");
  await page.goto("/meals");
  await expect(page.getByRole("link", { name: /ארוחת שבת/ })).toContainText("₪450");
  await page.goto("/expenses");
  const expense = page.getByRole("link", { name: /₪450/ }).filter({ hasText: "ארוחת שבת" });
  await expect(expense).toBeVisible();
  await expect(expense).toContainText("מכולת");

  // Clean up: the expense, then the meal (its tasks go with it).
  await expense.click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await expect(page.getByTestId("flash-toast")).toContainText("ההוצאה נמחקה");
  await page.goto("/meals");
  await page.getByRole("link", { name: /ארוחת שבת/ }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  // Wait for the delete to finish before leaving the page.
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await page.goto("/chores");
  await expect(page.getByTestId("chore-card").first()).not.toContainText("ארוחת שבת");
});

test("chores: day view with the week strip, past days and future days", async ({ page }) => {
  await signIn(page);
  const tone = async (name: string) => {
    await page.goto("/chores/all");
    const row = page.getByTestId("chore-row").filter({ has: page.getByText(name, { exact: true }) });
    return row.locator(".chore-bar").getAttribute("data-tone");
  };

  // The week is closed. "שבוע ▾" opens one row: Sunday to Saturday, today selected, small arrows at the ends.
  const days = page.locator(".week-day");
  const openWeek = async () => {
    const toggle = page.getByTestId("week-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(days).toHaveCount(7);
  };
  await page.goto("/chores");
  await expect(days).toHaveCount(0);
  await expect(page.getByTestId("week-toggle")).toHaveText("שבוע ▾");
  await openWeek();
  await expect(page.getByTestId("week-toggle")).toHaveText("שבוע ▴");
  await expect(days.first()).toContainText("א׳");
  await expect(days.first()).toContainText("29");
  const box = await days.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  // Every day and both arrows are 44px+ wide (#1534), at the test phone width.
  expect(box!.width).toBeGreaterThanOrEqual(44);
  for (const id of ["week-prev", "week-next"]) {
    const a = await page.getByTestId(id).boundingBox();
    expect(a!.width).toBeGreaterThanOrEqual(44);
    expect(a!.height).toBeGreaterThanOrEqual(44);
  }
  // No done dots and no range bar.
  await expect(page.locator(".week-dot")).toHaveCount(0);
  await expect(page.getByTestId("week-range")).toHaveCount(0);
  // Nothing sticks out sideways on a phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, "chores-week-open");
  await page.getByTestId("week-prev").click();
  await expect(page).toHaveURL(/\/chores\?day=2026-11-25$/);
  await expect(page.getByTestId("day-title")).toHaveText("יום ד׳ 25/11");
  await openWeek();
  await expect(days.first()).toContainText("22");
  await expect(page.getByTestId("to-today")).toBeVisible();
  await page.getByTestId("week-next").click();
  await expect(page).toHaveURL(/\/chores$/);
  await expect(page.getByTestId("day-title")).toHaveText("היום");
  await openWeek();
  await page.getByTestId("week-next").click();
  await expect(page).toHaveURL(/day=2026-12-09$/);
  await page.getByTestId("to-today").click();
  await expect(page).toHaveURL(/\/chores$/);

  // Yesterday is empty at first. Add a forgotten chore: it needed doing, now it is fresh.
  expect(await tone("כביסה")).not.toBe("fresh");
  await page.goto("/chores?day=2026-12-01");
  await expect(page.getByTestId("day-title")).toHaveText("אתמול");
  await expect(page.getByTestId("day-empty")).toHaveText("לא סומן כלום ביום הזה.");
  await page.getByRole("button", { name: "נעשה עוד משהו ביום הזה" }).click();
  await page.getByTestId("day-choices").getByRole("button", { name: "כביסה", exact: true }).click();
  await expect(page.getByTestId("day-log")).toHaveCount(1);
  await expect(page.getByTestId("day-log")).toContainText("כביסה");
  await expect(page.getByTestId("day-choices")).toHaveCount(0);
  await shot(page, "chores-past-day");

  // It is fresh now, and it stays on the day after a reload.
  await page.reload();
  await expect(page.getByTestId("day-log")).toHaveCount(1);
  expect(await tone("כביסה")).toBe("fresh");

  // Undo yesterday's log: the chore is due again after a reload.
  await page.goto("/chores?day=2026-12-01");
  await page.getByRole("button", { name: "ביטול: כביסה" }).click();
  await expect(page.getByTestId("day-empty")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("day-empty")).toBeVisible();
  expect(await tone("כביסה")).not.toBe("fresh");

  // A future day shows what is expected, with no done buttons. Shabbat says so.
  await page.goto("/chores?day=2026-12-03");
  await expect(page.getByTestId("day-title")).toHaveText("מחר");
  await expect(page.getByRole("heading", { name: "צפוי" })).toBeVisible();
  expect(await page.getByTestId("expected-row").count()).toBeGreaterThan(0);
  expect(await page.getByTestId("expected-row").count()).toBeLessThanOrEqual(3);
  // Expected chores are a quiet list: no border, so they do not look tappable.
  await expect(page.getByTestId("expected-row").first()).toHaveCSS("border-top-width", "0px");
  await page.goto("/chores?day=2026-12-08");
  await expect(page.getByTestId("day-title")).toHaveText("יום ג׳ 08/12");
  await page.goto("/chores?day=2026-12-03");
  await expect(page.getByRole("button", { name: /סימון כבוצע/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "נעשה עוד משהו ביום הזה" })).toHaveCount(0);
  await shot(page, "chores-expected");
  await page.goto("/chores?day=2026-12-05");
  await expect(page.getByText("שבת.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("expected-row")).toHaveCount(0);

  // The URL keeps the day on reload, and a bad day falls back to today.
  await page.goto("/chores?day=2026-11-28");
  await page.reload();
  await expect(page).toHaveURL(/day=2026-11-28$/);
  await expect(page.getByTestId("day-title")).toHaveText("יום ש׳ 28/11");
  await page.goto("/chores?day=nope");
  await expect(page.getByTestId("day-title")).toHaveText("היום");
});

test("chores: today lists what was done and can undo it", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/all");
  // A chore that is not on a today card: only then does the list show it.
  const circle = page.getByRole("button", { name: "סימון כבוצע: ניקוי מקרר" });
  // Start from a known state: a retry (or another spec) may have left it ticked.
  if ((await circle.getAttribute("aria-pressed")) === "true") {
    const reset = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
    await circle.click();
    await reset;
    await page.reload();
  }
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  await circle.click();
  await expect(page.getByRole("status")).toContainText("ניקוי מקרר ✓");
  await expect(circle).toHaveAttribute("aria-pressed", "true");
  await page.goto("/chores");
  const log = page.getByTestId("day-log").filter({ hasText: "ניקוי מקרר" });
  await expect(log).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "נעשה היום" })).toBeVisible();
  await log.getByRole("button", { name: "ביטול" }).click();
  await expect(log).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("day-log").filter({ hasText: "ניקוי מקרר" })).toHaveCount(0);
});

test("chores: the list keeps a lasting ✓ and row place, and says when it was done", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/all");
  const row = page.getByTestId("chore-row").filter({ hasText: "ניקוי מקרר" });
  // Freshness in words: when it was done or how late it is, then how often.
  await expect(row).toContainText(/נעשה|הגיע הזמן/);
  await expect(row).toContainText("כל חודש");
  const order = await page.getByTestId("chore-row").allInnerTexts();
  const index = order.findIndex((t) => t.includes("ניקוי מקרר"));

  const circle = row.getByRole("button", { name: "סימון כבוצע: ניקוי מקרר" });
  // Start from a known state: a retry (or another spec) may have left it ticked.
  if ((await circle.getAttribute("aria-pressed")) === "true") {
    const reset = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
    await circle.click();
    await reset;
    await page.reload();
  }
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  await circle.click();
  await expect(circle).toHaveAttribute("aria-pressed", "true");
  await expect(circle).toHaveText("✓");
  await expect(row.getByTestId("done-line")).toContainText("היום");
  await shot(page, "chores-all-done");
  // The row stays where it was.
  await expect.poll(async () => (await page.getByTestId("chore-row").allInnerTexts()).findIndex((t) => t.includes("ניקוי מקרר"))).toBe(index);

  // It survives a reload with ✓, and there is one line in "נעשה היום". A second tap unticks it.
  await page.reload();
  await expect(circle).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByTestId("done-line")).toContainText("היום");
  await page.goto("/chores");
  await expect(page.getByTestId("day-log").filter({ hasText: "ניקוי מקרר" })).toHaveCount(1);
  await page.goto("/chores/all");
  // The UI updates before the save finishes, so wait for the server action before reloading.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
  await circle.click();
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  await saved;
  await page.reload();
  await expect(circle).toHaveAttribute("aria-pressed", "false");
});

test("chores: a chore can have a fixed weekday, and switch back", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill("זבל לרחוב");
  await page.getByRole("button", { name: "ביום קבוע" }).click();
  await page.getByRole("checkbox", { name: "שלישי" }).check();
  await shot(page, "chores-fixed-day");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  const row = page.getByTestId("chore-row").filter({ hasText: "זבל לרחוב" });
  await expect(row).toContainText("כל יום שלישי");
  // No freshness bar for a fixed day.
  await expect(row.locator(".chore-bar")).toHaveCount(0);

  // The next Tuesday lists it as expected.
  await page.goto("/chores?day=2026-12-08");
  await expect(page.getByTestId("expected-row").filter({ hasText: "זבל לרחוב" })).toHaveCount(1);

  // Edit: it opens on "ביום קבוע · שלישי" and can go back to every N days.
  await page.goto("/chores/all");
  await row.getByRole("link").click();
  await expect(page.getByRole("button", { name: "ביום קבוע" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: "שלישי" })).toBeChecked();
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "שלישי" })).toHaveCount(0);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(row).toContainText("כל שבוע");
  await expect(row).not.toContainText("יום שלישי");
  await expect(row.locator(".chore-bar")).toHaveCount(1);

  // And the other way: any chore can become a fixed day.
  await row.getByRole("link").click();
  await page.getByRole("button", { name: "ביום קבוע" }).click();
  await page.getByRole("checkbox", { name: "ראשון" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(row).toContainText("כל יום ראשון");

  // Several days: pick Wednesday too. It is a card today (Wednesday) and expected next Sunday.
  await row.getByRole("link").click();
  await page.getByRole("checkbox", { name: "רביעי" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(row).toContainText("כל יום ראשון ורביעי");
  await page.goto("/chores");
  await expect(page.getByTestId("chore-card").filter({ hasText: "זבל לרחוב" })).toHaveCount(1);
  await shot(page, "chores-two-days");
  // On the full list, two days a week sits under "several times a week", not "once a week".
  await page.goto("/chores/all");
  await expect(page.getByRole("region", { name: "כמה פעמים בשבוע" }).getByTestId("chore-row").filter({ hasText: "זבל לרחוב" })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "פעם בשבוע-שבועיים" }).getByTestId("chore-row").filter({ hasText: "זבל לרחוב" })).toHaveCount(0);
  await page.goto("/chores?day=2026-12-06");
  await expect(page.getByTestId("expected-row").filter({ hasText: "זבל לרחוב" })).toHaveCount(1);
  await page.goto("/chores?day=2026-12-07");
  await expect(page.getByTestId("expected-row").filter({ hasText: "זבל לרחוב" })).toHaveCount(0);

  // No day picked: an error, nothing saved.
  await page.goto("/chores/all");
  await row.getByRole("link").click();
  await page.getByRole("checkbox", { name: "ראשון" }).uncheck();
  await page.getByRole("checkbox", { name: "רביעי" }).uncheck();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("בוחרים יום אחד לפחות")).toBeVisible();

  await remove(page, "/chores/all", "זבל לרחוב", "מחיקת מטלה");
});

test("chores: 'לא היום' hides a card for today and can be undone", async ({ page }) => {
  await signIn(page);
  // A retry must start clean: drop a chore left by a failed run, and any active pause.
  await remove(page, "/chores/all", "דילוג לבדיקה", "מחיקת מטלה");
  await endPauseIfActive(page);
  // A Wednesday chore (the pinned day) is always a card, whatever the other tests did.
  await page.goto("/chores/new");
  await page.getByLabel("שם המטלה").fill("דילוג לבדיקה");
  await page.getByRole("button", { name: "ביום קבוע" }).click();
  await page.getByRole("checkbox", { name: "רביעי" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await page.goto("/chores");
  const cards = page.getByTestId("chore-card");
  const mine = cards.filter({ hasText: "דילוג לבדיקה" });
  await expect(mine).toHaveCount(1);
  // The button is only as wide as its words, so a tap beside the done circle can't hit it.
  const skip = mine.getByRole("button", { name: /^לא היום/ });
  const skipBox = await skip.boundingBox();
  const infoBox = await mine.locator(".chore-info").boundingBox();
  expect(skipBox!.width).toBeLessThan(infoBox!.width * 0.7);
  expect(skipBox!.height).toBeGreaterThanOrEqual(43);
  await skip.click();
  await expect(page.getByRole("status")).toContainText("דילוג לבדיקה: לא היום");
  await expect(mine).toHaveCount(0);
  // A card that fills in after the skip is not left under the toast either.
  await expect.poll(async () => {
    const toastTop = (await page.getByRole("status").boundingBox())!.y;
    const dones = page.locator('.chore-cards > .chore-card[data-done="false"] .chore-done');
    const n = await dones.count();
    for (let i = 0; i < n; i++) {
      const b = await dones.nth(i).boundingBox();
      if (b && b.y + b.height > toastTop) return false;
    }
    return true;
  }).toBe(true);
  await shot(page, "chores-not-today");

  // Undo from the toast brings it back.
  await page.getByRole("button", { name: "בטל" }).click();
  await expect(mine).toHaveCount(1);
  await page.reload();
  await expect(mine).toHaveCount(1);

  // Skipped for real: it stays hidden after a reload, and nothing is logged as done.
  await mine.getByRole("button", { name: /^לא היום/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.reload();
  await expect(mine).toHaveCount(0);
  await expect(page.getByTestId("day-log").filter({ hasText: "דילוג לבדיקה" })).toHaveCount(0);

  await remove(page, "/chores/all", "דילוג לבדיקה", "מחיקת מטלה");
});

// The pause is global state. End any active pause first (a retry, or a failed earlier run).
async function endPauseIfActive(page: Page) {
  await page.goto("/chores/pause");
  await expect(page.getByRole("heading", { name: "הפסקה במטלות" })).toBeVisible();
  const end = page.getByTestId("pause-end");
  if ((await end.count()) > 0) {
    await end.click();
    await expect(page).toHaveURL(/\/chores$/);
  }
}

test("chores: the away pause stops the cards, shows its end date, and ends", async ({ page }) => {
  await signIn(page);
  await endPauseIfActive(page);
  try {
    await page.goto("/chores");
    await expect(page.getByTestId("chore-card").first()).toBeVisible();
    await page.getByTestId("room-more").click();
    await page.getByRole("link", { name: "הפסקה במטלות" }).click();
    await expect(page).toHaveURL(/\/chores\/pause(\?|$)/);

    // A bad date is refused.
    await page.getByLabel("מתי חוזרים").fill("לא תאריך");
    await page.getByRole("button", { name: "מתחילים הפסקה" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "כותבים תאריך" })).toBeVisible();
    // The form keeps what was typed (it is reset first, then refilled), so wait for that before typing again.
    await expect(page.getByLabel("מתי חוזרים")).toHaveValue("לא תאריך");

    await page.getByLabel("מתי חוזרים").fill("20/12/2026");
    await page.getByRole("button", { name: "מתחילים הפסקה" }).click();
    await expect(page).toHaveURL(/\/chores$/);
    await expect(page.getByTestId("pause-banner")).toContainText(/הפסקה עד[\s ](מחר|יום[\s ].׳)([\s ]\d\d\/\d\d(\/\d{4})?)?/);
    await expect(page.getByTestId("chore-card")).toHaveCount(0);
    await expect(page.getByTestId("chore-clear")).toHaveCount(0);
    await expect(page.getByText("אתם בהפסקה")).toHaveCount(0);
    await shot(page, "chores-away-pause");

    // Edit the end date, then end it.
    await page.getByTestId("pause-banner").getByRole("link", { name: "שינוי" }).click();
    await page.getByLabel("מתי חוזרים").fill("25/12/2026");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByTestId("pause-banner")).toContainText(/הפסקה עד[\s ](מחר|יום[\s ].׳)([\s ]\d\d\/\d\d(\/\d{4})?)?/);
    await page.getByTestId("pause-banner").getByRole("link", { name: "שינוי" }).click();
    await expect(page.getByTestId("pause-end")).toHaveText("חזרנו, מסיימים את ההפסקה");
    await page.getByTestId("pause-end").click();
    await expect(page).toHaveURL(/\/chores$/);
    await expect(page.getByTestId("pause-banner")).toHaveCount(0);
    await expect(page.getByTestId("chore-card").first()).toBeVisible();

    // A pause that has not started is cancelled, not "ended", and the two buttons do not touch.
    await page.goto("/chores/pause");
    const plus = (n: number) => new Date(Date.now() + n * 86_400_000);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const typed = (d: Date) => iso(d).split("-").reverse().join("/");
    await page.getByLabel("מתי יוצאים").fill(typed(plus(10)));
    await page.getByLabel("מתי חוזרים").fill(typed(plus(14)));
    await page.getByRole("button", { name: "מתחילים הפסקה" }).click();
    await expect(page).toHaveURL(/\/chores$/);
    // Other days (#1699): inside the pause only the banner speaks; outside it there is no banner.
    await page.goto(`/chores?day=${iso(plus(12))}`);
    await expect(page.getByTestId("pause-banner")).toBeVisible();
    await expect(page.getByText("אין משהו צפוי ליום הזה.")).toHaveCount(0);
    await page.goto(`/chores?day=${iso(plus(15))}`);
    await expect(page.getByTestId("pause-banner")).toHaveCount(0);
    await page.goto("/chores/pause");
    await expect(page.getByTestId("pause-end")).toHaveText("ביטול ההפסקה");
    const save = await page.getByRole("button", { name: "שמירה" }).boundingBox();
    const end = await page.getByTestId("pause-end").boundingBox();
    expect(end!.y - (save!.y + save!.height)).toBeGreaterThanOrEqual(12);
  } finally {
    // Never leave the pause on for the other tests.
    await endPauseIfActive(page);
  }
});

test("chores: an overlong name is kept and rejected with a visible error", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/new");

  const longName = "x".repeat(245);
  await page.getByLabel("שם המטלה").fill(longName);
  await expect(page.getByText(/עד 60 תווים/)).toBeVisible();
  await page.getByRole("button", { name: "כל שבוע", exact: true }).click();
  await page.getByRole("button", { name: "שמירה" }).click();

  await expect(page.locator(".field-error")).toContainText("60");
  await expect(page.getByLabel("שם המטלה")).toHaveValue(longName);
});

test("chores: a new chore asks when it was last done", async ({ page }) => {
  await signIn(page);
  const never = `תנור ${uid()}`;
  const today = `חלונות ${uid()}`;
  const week = `מקרר ${uid()}`;
  async function add(name: string, chip?: string) {
    await page.goto("/chores/new");
    await page.getByLabel("שם המטלה").fill(name);
    await expect(page.getByRole("button", { name: "מזמן" })).toHaveAttribute("aria-pressed", "true");
    if (chip) await page.getByRole("button", { name: chip, exact: true }).click();
    if (name === never) await shot(page, "chore-new-last-done");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/chores\/all$/);
  }
  await add(never);
  await add(today, "היום");
  await add(week, "לפני שבוע");
  await expect(page.getByTestId("chore-row").filter({ hasText: never })).toContainText("עוד לא נעשה");
  await expect(page.getByTestId("chore-row").filter({ hasText: today })).not.toContainText("עוד לא נעשה");
  await expect(page.getByTestId("chore-row").filter({ hasText: week })).not.toContainText("עוד לא נעשה");

  // Not on the edit form.
  await page.getByTestId("chore-row").filter({ hasText: never }).getByRole("link").click();
  await expect(page.getByText("מתי נעשתה לאחרונה?")).toHaveCount(0);
});
