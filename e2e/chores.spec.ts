import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

// The server clock is pinned to Wednesday 2026-12-02 12:00 (see playwright.config.ts).

async function addStore(page: Page, name: string, senders = "") {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("radio", { name: "חנות", exact: true }).check();
  if (senders) await page.getByLabel("שולחי חשבוניות במייל (לא חובה)").fill(senders);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function addLowItem(page: Page, name: string, store: string) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("0");
  await page.getByLabel("כמה צריך שיהיה בבית").fill("1");
  await page.getByRole("group", { name: "איפה קונים (לא חובה)" }).getByRole("radio", { name: store }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
}

async function setOrderDay(page: Page, day: string) {
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: "הזמנת סופר" }).getByRole("link").click();
  await page.getByRole("radio", { name: day }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
}

async function remove(page: Page, path: string, link: string, button: string) {
  await page.goto(path);
  const target = page.getByRole("link", { name: link }).first();
  if ((await target.count()) === 0) return;
  await target.click();
  await page.getByRole("button", { name: button }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
}

test("chores: see 3 cards, done, undo, finish all, add, edit and delete", async ({ page }) => {
  await signIn(page);

  // The שירות room on the floor plan shows today's progress and links to the chores.
  await page.goto("/");
  await expect(page.locator(".room-service .room-live")).toHaveText("0 מתוך 3 היום");
  await expect(page.locator(".room-service")).toHaveAttribute("href", "/chores");

  await page.goto("/chores");
  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  await expect(page.getByTestId("chores-date")).toHaveText("יום רביעי, 2 בדצמבר");
  const cards = page.getByTestId("chore-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("כלים");
  await expect(page.getByText("עוד 1 ←")).toBeVisible();
  // The week row has 7 dots, today is dashed, and nothing says "overdue".
  await expect(page.locator(".chore-dot")).toHaveCount(7);
  await expect(page.locator('.chore-dot[data-today="true"]')).toHaveCount(1);
  await expect(page.getByText("באיחור")).toHaveCount(0);
  const box = await cards.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(72);
  const button = page.getByRole("button", { name: "סימון כבוצע: כלים" });
  const buttonBox = await button.boundingBox();
  expect(buttonBox!.width).toBeGreaterThanOrEqual(52);
  await shot(page, "chores-today");

  // Done shows the toast; undo brings it back.
  await button.click();
  await expect(page.getByRole("status")).toContainText("כלים ✓");
  await expect(page.getByTestId("week-line")).toHaveText("השבוע עשיתם דבר אחד ביחד");
  await page.getByRole("button", { name: "בטל" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: כלים" })).toBeEnabled();
  await expect(page.getByTestId("week-line")).toHaveCount(0);

  // Finish all 3.
  for (const name of ["כלים", "ניגוב משטחים", "שואב אבק"]) {
    await page.getByRole("button", { name: `סימון כבוצע: ${name}` }).click();
    await expect(page.getByRole("button", { name: `סימון כבוצע: ${name}` })).toHaveAttribute("aria-pressed", "true");
  }
  await expect(page.getByTestId("chore-clear")).toHaveText("הכול נקי להיום");
  await expect(page.getByTestId("week-line")).toHaveText("השבוע עשיתם 3 דברים ביחד");
  await expect(cards).toHaveCount(3);
  // One optional bonus chore.
  await expect(page.getByRole("button", { name: "סימון כבוצע: כביסה" })).toBeVisible();
  await shot(page, "chores-clear");

  // Reload keeps the same 3 done cards.
  await page.reload();
  await expect(page.getByTestId("chore-clear")).toBeVisible();
  await expect(cards).toHaveCount(3);

  // A checked chore can be unticked later (after the toast is gone), and it stays unticked.
  await page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("chore-clear")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "סימון כבוצע: ניגוב משטחים" }).click();
  await expect(page.getByTestId("chore-clear")).toBeVisible();

  // All of today's cards are done: the room says so.
  await page.goto("/");
  await expect(page.locator(".room-service .room-live")).toHaveText("3 מתוך 3 היום");

  // All chores: grouped, add one.
  await page.goto("/chores");
  await page.getByRole("link", { name: /עוד \d+ ←|כל המטלות ←/ }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByRole("heading", { name: "כל יום-יומיים" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "פעם בכמה זמן" })).toBeVisible();
  await expect(page.getByTestId("chore-row")).toHaveCount(15);
  await shot(page, "chores-all");

  await page.getByRole("link", { name: "+ מטלה חדשה" }).click();
  await page.getByLabel("שם המטלה").fill("מדיח כלים");
  await page.getByRole("button", { name: "לעיתים קרובות" }).click();
  await expect(page.getByLabel("מספר ימים")).toHaveValue("2");
  await page.getByLabel("מספר ימים").fill("3");
  await page.getByRole("radio", { name: "קטנה" }).check();
  await page.getByLabel("דקות (לא חובה)").fill("10");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(16);
  await expect(page.getByTestId("chore-row").filter({ hasText: "מדיח כלים" })).toContainText("כל 3 ימים · 10 דק׳");

  // A bad number shows an error and saves nothing.
  await page.getByRole("link", { name: "+ מטלה חדשה" }).click();
  await page.getByLabel("שם המטלה").fill("בדיקה");
  await page.getByLabel("מספר ימים").fill("0");
  await page.getByRole("radio", { name: "גדולה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר ימים");
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(16);

  // Edit, then delete (only inside edit, at the bottom). Save and delete return to the list.
  await page.getByTestId("chore-row").filter({ hasText: "מדיח כלים" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "עריכת מטלה" })).toBeVisible();
  await page.getByLabel("שם המטלה").fill("מדיח");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row").filter({ hasText: "מדיח" })).toHaveCount(1);

  await page.getByTestId("chore-row").filter({ hasText: "מדיח" }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(15);
});

test("chores: order day card shows the list, then saves one expense per store", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const shop = `שופרסל ${id}`;
  const mail = `אונליין ${id}`;
  const rice = `אורז ${id}`;
  const soap = `סבון ${id}`;
  try {
    // The pinned day is Wednesday: the card is not there, then it is once the order day is set to Wednesday.
    await page.goto("/chores");
    await expect(page.getByTestId("order-card")).toHaveCount(0);

    await addStore(page, shop);
    await addStore(page, mail, "@shop-mail.example.com");
    await addLowItem(page, rice, shop);
    await addLowItem(page, soap, mail);
    await setOrderDay(page, "רביעי");

    await page.goto("/chores");
    const card = page.getByTestId("order-card");
    await expect(card).toContainText(/יום הזמנת סופר\. הרשימה מוכנה: \d+ מוצרים/);
    await expect(card).toHaveCSS("background-color", "rgb(255, 212, 71)");
    await expect(card).toHaveCSS("background-image", "none");

    // The list opens, and back returns to the chores screen.
    await card.getByRole("link", { name: "לרשימה ←" }).click();
    await expect(page).toHaveURL(/\/inventory\/shopping/);
    await expect(page.getByRole("checkbox", { name: rice })).toBeVisible();
    await page.getByRole("link", { name: /^→/ }).first().click();
    await expect(page).toHaveURL(/\/chores$/);

    // After ordering: one amount per store. A bad amount saves nothing.
    await page.getByRole("button", { name: "סימון כבוצע: הזמנת סופר" }).click();
    const sheet = page.getByTestId("order-sheet");
    await expect(sheet).toContainText("הוזמן? נרשום את ההוצאה");
    await expect(sheet.getByText("המייל מהחנות ירשום לבד")).toHaveCount(1);
    await sheet.getByLabel(`${shop} (₪)`).fill("abc");
    await sheet.getByRole("button", { name: "שמירה" }).click();
    await expect(sheet.locator(".field-error")).toContainText("הסכום");
    await sheet.getByLabel(`${shop} (₪)`).fill("1234.50");
    await shot(page, "chores-order");
    await sheet.getByRole("button", { name: "שמירה" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await expect(sheet).toHaveCount(0);

    // Still done after a reload, and the expense is there for the store that was paid.
    await page.reload();
    await expect(page.getByTestId("order-card")).toHaveAttribute("data-done", "true");
    await page.goto("/expenses?month=2026-12");
    const expense = page.getByRole("link", { name: /₪1,234\.50/ }).filter({ hasText: `${shop} · קניות: פריט אחד` });
    await expect(expense).toBeVisible();
    await expect(expense).toContainText("מכולת");
    await expect(page.getByRole("link", { name: /קניות: פריט אחד/ }).filter({ hasText: mail })).toHaveCount(0);
    await expense.click();
    await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
  } finally {
    await setOrderDay(page, "שני");
    await remove(page, "/inventory", rice, "מחיקת פריט");
    await remove(page, "/inventory", soap, "מחיקת פריט");
    await remove(page, "/settings/stores", shop, "מחיקת מקום קנייה");
    await remove(page, "/settings/stores", mail, "מחיקת מקום קנייה");
  }
});
