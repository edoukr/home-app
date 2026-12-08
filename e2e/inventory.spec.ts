import { expect, test, type Page } from "@playwright/test";
import { pickCategory, shot, signIn } from "./helpers";

async function addItem(page: Page, f: { name: string; place: string; category?: string; amount?: string; unit?: string; want?: string; counted?: boolean; price?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: f.place }).check();
  await pickCategory(page, f.category ?? "אחר");
  await page.getByText("עוד פרטים").click();
  if (f.unit) await page.getByRole("radio", { name: f.unit }).check();
  if (f.counted !== undefined) await page.getByRole("radio", { name: f.counted ? "כן" : "לא, רק יש / נגמר" }).check();
  if (f.counted !== false) await page.getByLabel("כמות", { exact: true }).fill(f.amount ?? "1");
  if (f.want && f.counted !== false) await page.getByLabel("כמה צריך שיהיה בבית").fill(f.want);
  if (f.price) await page.getByLabel("מחיר (₪, לא חובה)").fill(f.price);
  await page.getByRole("button", { name: "שמירה" }).click();
  // A fresh form to add another one.
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
}

/** Delete an item from its edit page. */
async function removeItem(page: Page, name: string) {
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
  await expect(page).toHaveURL(/\/inventory(\?|$)/);
}

const chip = (page: Page, name: string) => page.getByRole("button", { name: `כמות: ${name}`, exact: true });
const cart = (page: Page, name: string) => page.getByRole("button", { name: `נגמר: ${name}`, exact: true });
const bought = (page: Page, name: string) => page.getByRole("button", { name: `קניתי: ${name}`, exact: true });
const row = (page: Page, name: string) => page.locator(".inv-item", { has: page.getByRole("link", { name, exact: true }) });
const sheetButton = (page: Page, label: string, name: string) => page.getByRole("button", { name: `${label}: ${name}`, exact: true });

test("add items, run one low, see it in the low list, shopping list and home room", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const rice = `אורז ${id}`;
  const milk = `חלב ${id}`;
  const soap = `סבון כלים ${id}`;
  await addItem(page, { name: rice, place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: "3" });
  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים", amount: "1", price: "7.9" });
  await addItem(page, { name: soap, place: "ניקיון", category: "ניקיון", amount: "4", want: "2" });

  // One milk when we want one is fine: nothing to buy, and the row has just the one button (no "1 of 1").
  await expect(chip(page, milk)).toHaveCount(0);
  await expect(cart(page, milk)).toHaveText("נגמר");
  await expect(row(page, milk)).not.toContainText("מתוך");
  await expect(chip(page, soap)).toHaveText("4");

  // Other specs' items share the store, so only check the room shows a stock line.
  await page.goto("/");
  await expect(page.locator(".room-kitchen .room-live")).toHaveText(/במלאי|להיגמר|חסר/);

  // "נגמר" means none left: the row says so, and it is on the list.
  await page.goto("/inventory");
  await cart(page, milk).click();
  // One button on a row that is out: "קניתי". No second "out" button.
  await expect(cart(page, milk)).toHaveCount(0);
  await expect(page.getByRole("button", { name: `קניתי: ${milk}`, exact: true })).toHaveText("קניתי");
  await expect(chip(page, milk)).toHaveText("0");
  await expect(row(page, milk)).toContainText("חסר 1");
  await expect(chip(page, milk)).toHaveClass(/inv-chip-low/);
  await shot(page, "kitchen-ran-out");
  // No separate "to buy" section: the item stays in its group, one line links to the shopping list.
  await expect(page.getByRole("heading", { name: "צריך לקנות" })).toHaveCount(0);
  await expect(page.getByTestId("tile-out")).toHaveAttribute("href", "/inventory/shopping?from=%2Finventory");
  await expect(page.getByTestId("tile-out")).toContainText("נגמר");
  await expect(page.getByText("דברים לקנות")).toHaveCount(0);

  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(milk);

  await page.goto("/");
  await expect(page.locator(".room-kitchen .room-live")).toContainText("חסר:");

  await page.goto("/inventory");
  await chip(page, milk).click();
  await sheetButton(page, "עוד", milk).click();
  // Back to one of one: the count goes away again.
  await expect(chip(page, milk)).toHaveCount(0);

  for (const name of [rice, milk, soap]) await removeItem(page, name);
});

test("new item: one category row opens the list, save stays on screen at 360px", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/inventory/new");
  const group = page.getByRole("group", { name: "קטגוריה" });
  await expect(group.getByText("קטגוריה: אחר")).toBeVisible();
  // One marker per collapsible row: no arrow in the text, the shared ::after is the only one.
  await expect(group.locator("summary")).not.toContainText(/[›‹]/);
  // The chips are folded away and the save button is on the first screen.
  await expect(group.getByRole("radio", { name: "מוצרי חלב וביצים" })).toBeHidden();
  await expect(page.getByRole("button", { name: "שמירה" })).toBeInViewport();
  await page.getByLabel("שם").fill(`חלב ${Date.now()}`);
  await expect(group.getByText("קטגוריה: מוצרי חלב וביצים")).toBeVisible();
  await group.getByText(/^קטגוריה:/).click();
  await shot(page, "pantry-category-row");
  await group.getByRole("radio", { name: "פירות וירקות" }).check();
  await expect(group.getByText("קטגוריה: פירות וירקות")).toBeVisible();
  await expect(group.getByRole("radio", { name: "מוצרי חלב וביצים" })).toBeHidden();
});

test("sheet: have, want and 'we have everything'", async ({ page }) => {
  await signIn(page);
  const name = `שמן ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "1", want: "2" });
  await expect(chip(page, name)).toHaveText("1");
  await expect(chip(page, name)).toHaveClass(/inv-chip-low/);

  await chip(page, name).click();
  await sheetButton(page, "עוד", name).click();
  await expect(chip(page, name)).toHaveText("2");
  await expect(chip(page, name)).not.toHaveClass(/inv-chip-low/);

  await sheetButton(page, "עוד צריך", name).click();
  await expect(chip(page, name)).toHaveText("2");
  await expect(chip(page, name)).toHaveClass(/inv-chip-low/);
  await expect(page.getByLabel(`צריך שיהיה: ${name}`)).toHaveText("3");
  await sheetButton(page, "פחות צריך", name).click();
  await sheetButton(page, "פחות צריך", name).click();
  await expect(page.getByLabel(`צריך שיהיה: ${name}`)).toHaveText("1");

  await sheetButton(page, "עוד צריך", name).click();
  await sheetButton(page, "עוד צריך", name).click();
  await sheetButton(page, "עוד צריך", name).click();
  await expect(page.getByLabel(`צריך שיהיה: ${name}`)).toHaveText("4");
  await expect(row(page, name)).toContainText("חסר 2");
  await page.getByRole("button", { name: "יש לנו הכול" }).click();
  await expect(chip(page, name)).toHaveText("4");
  await expect(page.getByLabel(`יש עכשיו: ${name}`)).toHaveText("4");
  await expect(row(page, name)).not.toContainText("חסר");

  await removeItem(page, name);
});

test("fast taps are not lost: 5 taps = +5", async ({ page }) => {
  await signIn(page);
  const name = `ביצים ${Date.now()}`;
  await addItem(page, { name, place: "מקרר", amount: "0", want: "10" });
  await chip(page, name).click();
  const plus = sheetButton(page, "עוד", name);
  for (let i = 0; i < 5; i++) await plus.click({ delay: 0 });
  await expect(chip(page, name)).toHaveText("5");
  await page.reload();
  await expect(chip(page, name)).toHaveText("5");
  await removeItem(page, name);
});

test("cart: mark by hand, and turning it off keeps a low item listed", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const full = `קפה ${id}`;
  const low = `תה ${id}`;
  await addItem(page, { name: full, place: "מזווה", amount: "3", want: "1" });
  await addItem(page, { name: low, place: "מזווה", amount: "0", want: "1" });
  // "נגמר" only on a row that still has stock; a row at 0 has "קניתי" only.
  await expect(cart(page, full)).toHaveText("נגמר");
  await expect(cart(page, low)).toHaveCount(0);
  await expect(bought(page, low)).toHaveText("קניתי");

  await cart(page, full).click();
  await expect(bought(page, full)).toBeVisible();
  await expect(cart(page, full)).toHaveCount(0);
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(full);

  // "קניתי": back to what we want, off the list.
  await page.goto("/inventory");
  await bought(page, full).click();
  await expect(cart(page, full)).toBeVisible();
  await bought(page, low).click();
  await expect(cart(page, low)).toBeVisible();
  await expect(chip(page, low)).toHaveCount(0);

  for (const name of [full, low]) await removeItem(page, name);
});

test("not counted: the chip cycles יש, נגמר בקרוב, נגמר", async ({ page }) => {
  await signIn(page);
  const name = `מלח ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", counted: false });
  const state = page.getByRole("button", { name: `מצב: ${name}`, exact: true });
  await expect(state).toHaveText("יש");
  await expect(state).not.toHaveClass(/inv-chip-low/);

  await state.click();
  await expect(state).toHaveText("נגמר בקרוב");
  await expect(state).toHaveClass(/inv-chip-low/);

  await state.click();
  await expect(state).toHaveText("נגמר");
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(name);

  await page.goto("/inventory");
  await page.getByRole("button", { name: `מצב: ${name}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `מצב: ${name}`, exact: true })).toHaveText("יש");

  await removeItem(page, name);
});

test("suggestions: 'אולי נגמר?' can add to the list or hide", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const add = `פסטה ${id}`;
  const skip = `אורז ${id}`;
  for (const name of [add, skip]) await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);

  // Using 3 quickly teaches the rate: 2 left runs out within days, but it is above want, so it is only a suggestion.
  for (const name of [add, skip]) {
    await chip(page, name).click();
    for (const n of [4, 3, 2]) {
      await sheetButton(page, "פחות", name).click();
      await expect(chip(page, name)).toHaveText(`${n}`);
    }
  }
  const maybe = page.getByTestId("maybe-list");
  await expect(page.getByRole("heading", { name: "אולי נגמר?" })).toBeVisible();
  await expect(maybe).toContainText(add);
  await expect(maybe).toContainText(skip);
  await expect(cart(page, add)).toBeVisible();

  await page.getByRole("button", { name: `הוסף לרשימה: ${add}` }).click();
  await expect(bought(page, add)).toBeVisible();
  await expect(maybe).not.toContainText(add);

  await page.getByRole("button", { name: `לא צריך: ${skip}` }).click();
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);
  await expect(cart(page, skip)).toBeVisible();

  for (const name of [add, skip]) await removeItem(page, name);
});

test("edit and delete an item (deletes at once, with an undo)", async ({ page }) => {
  await signIn(page);
  const name = `קפה ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "2" });
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByLabel("שם").fill(`${name} טורקי`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("link", { name: `${name} טורקי`, exact: true })).toBeVisible();

  await page.getByRole("link", { name: `${name} טורקי`, exact: true }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toContainText(`נמחק: ${name} טורקי`);
  await expect(page.getByRole("link", { name: `${name} טורקי`, exact: true })).toHaveCount(0);
  // Undo: it comes back and the toast goes.
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("delete-toast")).toHaveCount(0);
  await expect(page.getByRole("link", { name: `${name} טורקי`, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/inventory$/);
  await removeItem(page, `${name} טורקי`);
});

test("undo of a delete brings back the item with its refill rate", async ({ page }) => {
  await signIn(page);
  const name = `אורז ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  await chip(page, name).click();
  for (const n of [4, 3, 2]) {
    await sheetButton(page, "פחות", name).click();
    await expect(chip(page, name)).toHaveText(`${n}`);
  }
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByTestId("rate")).toContainText("קצב: ~");
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("link", { name, exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByTestId("rate")).toContainText("קצב: ~");
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("quick add: name and Save, place follows the category, then a fresh form", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const rice = `אורז ${id}`;
  const soap = `סבון כלים ${id}`;
  await page.goto("/inventory/new");
  const places = page.getByRole("group", { name: "מקום" });
  // Only the essentials show: the rest is under "more details".
  await expect(page.getByLabel("כמות", { exact: true })).toBeHidden();
  await expect(page.getByRole("radio", { name: "ק״ג" })).toBeHidden();

  // Milk: type the name and save. Category and place are chosen for us.
  await page.getByLabel("שם").fill(milk);
  await expect(places.getByRole("radio", { name: "מקרר" })).toBeChecked();
  await shot(page, "inventory-quick-add");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await expect(page.getByTestId("added")).toContainText(milk);
  await expect(page.getByLabel("שם")).toHaveValue("");

  // Rice goes to the pantry, and a place picked by hand sticks.
  await page.getByLabel("שם").fill(rice);
  await expect(places.getByRole("radio", { name: "מזווה" })).toBeChecked();
  await page.getByLabel("שם").fill(soap);
  await expect(places.getByRole("radio", { name: "ניקיון" })).toBeChecked();
  await places.getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("שם").fill(rice);
  await expect(places.getByRole("radio", { name: "אחר" })).toBeChecked();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("added")).toContainText(rice);

  // The next unknown item starts from the last place used.
  await page.getByLabel("שם").fill(`דבר ${id}`);
  await expect(places.getByRole("radio", { name: "אחר" })).toBeChecked();

  await removeItem(page, milk);
  await removeItem(page, rice);
});

test("shows an error for a bad amount and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("מלח");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "אחר" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("1.234");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר בין 0");
  await expect(page.getByLabel("שם")).toHaveValue("מלח");
});

test("the form: counting follows the unit until you choose, and hides the amounts", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByText("עוד פרטים").click();
  const counted = page.getByRole("group", { name: "לספור כמויות?" });
  await expect(counted.getByRole("radio", { name: "כן" })).toBeChecked();
  await expect(page.getByLabel("כמות", { exact: true })).toBeVisible();

  await page.getByRole("radio", { name: "גרם" }).check();
  await expect(counted.getByRole("radio", { name: "לא, רק יש / נגמר" })).toBeChecked();
  await expect(page.getByLabel("כמות", { exact: true })).toHaveCount(0);

  await page.getByRole("radio", { name: "ליטר" }).check();
  await expect(counted.getByRole("radio", { name: "כן" })).toBeChecked();

  // After a choice by hand, the unit stops deciding.
  await counted.getByRole("radio", { name: "לא, רק יש / נגמר" }).check();
  await page.getByRole("radio", { name: "ק״ג" }).check();
  await expect(counted.getByRole("radio", { name: "לא, רק יש / נגמר" })).toBeChecked();
});

test("units: flour in kg steps by 1 and goes on the shopping list with its unit", async ({ page }) => {
  await signIn(page);
  const name = `קמח ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "ק״ג", amount: "3", want: "2" });
  await expect(chip(page, name)).toHaveText("3 ק״ג");

  await chip(page, name).click();
  await sheetButton(page, "פחות", name).click();
  await expect(chip(page, name)).toHaveText("2 ק״ג");
  await sheetButton(page, "פחות", name).click();
  await expect(chip(page, name)).toHaveText("1 ק״ג");
  await sheetButton(page, "פחות", name).click();
  await expect(chip(page, name)).toHaveText("0 ק״ג");

  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(`${name} 2 ק״ג`);

  await removeItem(page, name);
});

test("units: counted grams step by 100", async ({ page }) => {
  await signIn(page);
  const name = `סוכר ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "גרם", counted: true, amount: "250", want: "500" });
  await expect(chip(page, name)).toHaveText("250 גרם");
  await chip(page, name).click();
  await sheetButton(page, "פחות", name).click();
  await expect(chip(page, name)).toHaveText("150 גרם");
  await removeItem(page, name);
});

test("the edit page shows how fast an item is used", async ({ page }) => {
  await signIn(page);
  const name = `דבש ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  await chip(page, name).click();
  for (const n of [4, 3, 2]) {
    await sheetButton(page, "פחות", name).click();
    await expect(chip(page, name)).toHaveText(`${n}`);
  }
  // It runs out soon, so it is a suggestion at the top and also in its group.
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByTestId("rate")).toContainText("קצב: ~");
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
  await expect(page).toHaveURL(/\/inventory(\?|$)/);
});

test("320px: a long name stays on one line next to its chip and cart", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 640 });
  const name = "תפוחי אדמה";
  await page.goto("/inventory");
  if (await page.getByRole("link", { name, exact: true }).count()) await removeItem(page, name);
  await addItem(page, { name, place: "מזווה", unit: "ק״ג", amount: "0", want: "1" });
  await expect(chip(page, name)).toHaveText("0 ק״ג");
  const box = await page.getByRole("link", { name, exact: true }).first().boundingBox();
  // One line is about 28px high; two would be 50px or more.
  expect(box!.height).toBeLessThan(40);
  await shot(page, "pantry-row-320");
  await removeItem(page, name);
});

test("categories: guess from the name, group both ways, grouped shopping list", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const cheese = `גבינה ${id}`;
  const soap = `סבון כלים ${id}`;

  // The guess pre-selects a category, and the user can change it.
  await page.goto("/inventory/new");
  const categories = page.getByRole("group", { name: "קטגוריה" });
  await page.getByLabel("שם").fill(milk);
  await expect(categories.getByText("קטגוריה: מוצרי חלב וביצים")).toBeVisible();
  await pickCategory(page, "אחר");
  await page.getByLabel("שם").fill(cheese);
  await expect(categories.getByText("קטגוריה: אחר")).toBeVisible();

  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים", amount: "0" });
  await addItem(page, { name: cheese, place: "מקרר", category: "מוצרי חלב וביצים", amount: "0" });
  await addItem(page, { name: soap, place: "מזווה", category: "ניקיון", amount: "0" });

  await expect(chip(page, milk)).toHaveClass(/inv-chip-low/);
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  const list = page.getByTestId("shopping-list");
  const group = (title: string) => list.locator(".shop-group", { has: page.getByRole("heading", { name: title, level: 3 }) });
  await expect(group("מוצרי חלב וביצים")).toContainText(milk);
  await expect(group("מוצרי חלב וביצים")).toContainText(cheese);
  await expect(group("ניקיון")).toContainText(soap);
  await expect(group("ניקיון")).not.toContainText(milk);

  // Put them in stock. They stay in their groups (they never moved).
  await page.goto("/inventory");
  await expect(page.getByRole("heading", { name: /^מוצרי חלב וביצים \(\d+\)$/, level: 2 })).toBeVisible();
  for (const name of [milk, cheese, soap]) {
    await chip(page, name).click();
    await sheetButton(page, "עוד", name).click();
    await expect(chip(page, name)).toHaveCount(0);
  }
  await expect(page.getByRole("heading", { name: /^מוצרי חלב וביצים \(\d+\)$/, level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^ניקיון \(\d+\)$/, level: 2 })).toBeVisible();

  // By store, and the choice sticks after a reload.
  await page.getByRole("button", { name: "לפי חנות" }).click();
  await expect(page.getByRole("button", { name: "לפי חנות" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "לפי מקום" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^בלי חנות \(\d+\)$/, level: 2 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "לפי חנות" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "לפי קטגוריה" }).click();
  await expect(page.getByRole("button", { name: "לפי קטגוריה" })).toHaveAttribute("aria-pressed", "true");

  // An old cookie value falls back to category.
  await page.context().addCookies([{ name: "inventory-view", value: "place", url: page.url() }]);
  await page.reload();
  await expect(page.getByRole("button", { name: "לפי קטגוריה" })).toHaveAttribute("aria-pressed", "true");

  for (const name of [milk, cheese, soap]) await removeItem(page, name);
});

test("form: have and need boxes match and line up", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByText("עוד פרטים").click();
  const have = page.getByLabel("כמות");
  const need = page.getByLabel("כמה צריך שיהיה בבית");
  const [a, b] = await Promise.all([have.boundingBox(), need.boundingBox()]);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
  expect(Math.abs(a!.height - b!.height)).toBeLessThan(1);
  const size = (el: Element) => getComputedStyle(el).fontSize;
  expect(await have.evaluate(size)).toBe(await need.evaluate(size));
});

test("adding a name that is already in the pantry opens the existing item", async ({ page }) => {
  await signIn(page);
  const milk = `חלב ${Date.now()}`;
  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים" });

  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(`  ${milk}  `);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" }).check();
  await pickCategory(page, "מוצרי חלב וביצים");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("duplicate")).toContainText(`${milk} כבר במלאי`);
  await shot(page, "pantry-duplicate");

  await page.getByRole("link", { name: "לפתיחת הפריט" }).click();
  await expect(page).toHaveURL(/\/inventory\/[^/]+/);
  await expect(page.getByLabel("שם")).toHaveValue(milk);

  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: milk, exact: true })).toHaveCount(1);
});

test("renaming an item to a name already in the pantry is refused", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const eggs = `ביצים ${id}`;
  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים" });
  await addItem(page, { name: eggs, place: "מקרר", category: "מוצרי חלב וביצים" });

  await page.getByRole("link", { name: milk, exact: true }).click();
  await page.getByLabel("שם").fill(eggs);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("duplicate")).toContainText(`${eggs} כבר במלאי`);

  // Saving an item under its own name is fine.
  await page.getByLabel("שם").fill(milk);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await expect(page.getByRole("link", { name: eggs, exact: true })).toHaveCount(1);

  for (const name of [milk, eggs]) await removeItem(page, name);
});

test("a name over 80 characters is refused, not cut", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("x".repeat(300));
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "עד 80 תווים" })).toBeVisible();
  await expect(page.getByLabel("שם")).toHaveValue("x".repeat(300));
});

test("editing an item the other person deleted says so and can add it again", async ({ page, context }) => {
  await signIn(page);
  const name = `שוקולד ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "2", want: "1" });
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByLabel("כמות", { exact: true }).fill("5");
  await page.getByLabel("הערה (מותג, אחוזים… לא חובה)").fill("מריר 70%");

  // The other phone deletes it meanwhile.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(other.getByTestId("delete-toast")).toBeVisible();
  await other.close();

  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("gone")).toContainText("הפריט נמחק בינתיים");
  await expect(page.getByLabel("כמות", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("הערה (מותג, אחוזים… לא חובה)")).toHaveValue("מריר 70%");
  await shot(page, "item-deleted-meanwhile");
  await page.getByRole("button", { name: "להוסיף אותו מחדש" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByLabel("כמות", { exact: true })).toHaveValue("5");
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("new item: plurals and staples get a category guess", async ({ page }) => {
  await signIn(page);
  const categories = page.getByRole("group", { name: "קטגוריה" });
  for (const [name, category] of [["לימונים", "פירות וירקות"], ["לבנה", "מוצרי חלב וביצים"], ["שוקו", "מוצרי חלב וביצים"]]) {
    await page.goto("/inventory/new");
    await page.getByLabel("שם").fill(name);
    await expect(categories.getByText(`קטגוריה: ${category}`)).toBeVisible();
  }
});

test("one tap on a row does not refetch the whole app in the background", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const names = [1, 2, 3, 4, 5, 6].map((n) => `פריט ${n} ${id}`);
  for (const name of names) await addItem(page, { name, place: "מזווה", amount: "2" });
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: names[0], exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const gets: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && r.headers()["rsc"]) gets.push(r.url());
  });
  await cart(page, names[0]).click();
  await page.waitForLoadState("networkidle");
  // The list refreshes; there is no fetch per visible row.
  expect(gets.length).toBeLessThanOrEqual(3);
  expect(gets.filter((u) => /\/inventory\/[^/?]+(\?|$)/.test(u) && !u.includes("/shopping"))).toEqual([]);
});

test("select mode: pick several items and delete them together (at once, with undo)", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const names = [`בחירה א ${id}`, `בחירה ב ${id}`, `בחירה ג ${id}`];
  for (const name of names) await addItem(page, { name, place: "מזווה" });
  await page.goto("/inventory");
  await page.getByRole("searchbox", { name: "חיפוש במלאי" }).fill(String(id));

  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await expect(page.getByTestId("picked-count")).toHaveText("לא נבחרו פריטים");
  await expect(page.getByRole("button", { name: "מחיקה", exact: true })).toBeDisabled();
  await page.getByRole("checkbox", { name: `בחירה: ${names[0]}` }).check();
  await page.getByRole("checkbox", { name: `בחירה: ${names[1]}` }).check();
  await expect(page.getByTestId("picked-count")).toHaveText("נבחרו 2 פריטים");
  await shot(page, "inventory-select");

  // Up to 5 items delete at once, with an undo toast.
  await page.getByRole("button", { name: "מחיקה", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "אישור מחיקה" })).toHaveCount(0);
  await expect(page.getByTestId("delete-toast")).toContainText("נמחקו 2 פריטים");
  await shot(page, "inventory-deleted-undo");

  // Back to the normal list: the two are gone, the third stays.
  await expect(page.getByRole("button", { name: "בחירה", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: names[0], exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: names[1], exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: names[2], exact: true })).toBeVisible();

  // Undo brings both back.
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("link", { name: names[0], exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: names[1], exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: names[0], exact: true })).toBeVisible();

  // "בחירת הכול" picks what the search shows.
  await page.getByRole("searchbox", { name: "חיפוש במלאי" }).fill(String(id));
  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await page.getByRole("button", { name: "בחירת הכול" }).click();
  await expect(page.getByTestId("picked-count")).toHaveText("נבחרו 3 פריטים");
  await page.getByRole("button", { name: "מחיקה", exact: true }).click();
  await expect(page.getByTestId("no-match")).toBeVisible();
});

test("select mode: deleting more than 5 items asks first", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const names = [1, 2, 3, 4, 5, 6].map((n) => `מחיקה המונית ${n} ${id}`);
  for (const name of names) await addItem(page, { name, place: "מזווה" });
  await page.goto("/inventory");
  await page.getByRole("searchbox", { name: "חיפוש במלאי" }).fill(String(id));
  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await page.getByRole("button", { name: "בחירת הכול" }).click();
  await page.getByRole("button", { name: "מחיקה", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "אישור מחיקה" })).toContainText("למחוק 6 פריטים?");
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(page.getByRole("checkbox", { name: `בחירה: ${names[0]}` })).toBeVisible();
  await page.getByRole("button", { name: "מחיקה", exact: true }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("delete-toast")).toContainText("נמחקו 6 פריטים");
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("link", { name: names[5], exact: true })).toBeVisible();
  // Clean up.
  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await page.getByRole("button", { name: "בחירת הכול" }).click();
  await page.getByRole("button", { name: "מחיקה", exact: true }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("no-match")).toBeVisible();
});
