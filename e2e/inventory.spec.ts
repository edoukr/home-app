import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

async function addItem(page: Page, f: { name: string; place: string; category?: string; amount: string; unit?: string; want?: string; store?: string; price?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: f.place }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: f.category ?? "אחר" }).check();
  if (f.unit) await page.getByRole("radio", { name: f.unit }).check();
  await page.getByLabel("כמות").fill(f.amount);
  if (f.want) await page.getByLabel("כמה צריך שיהיה בבית").fill(f.want);
  if (f.store) await page.getByLabel("איפה קונים (לא חובה)").fill(f.store);
  if (f.price) await page.getByLabel("מחיר (₪, לא חובה)").fill(f.price);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
}

test("add items, run one low, see it in the low list, shopping list and home room", async ({ page }) => {
  await signIn(page);
  await addItem(page, { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: "3" });
  await addItem(page, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "1", store: "שופרסל", price: "7.9" });
  await addItem(page, { name: "סבון כלים", place: "ניקיון", category: "ניקיון", amount: "4", want: "2" });

  // One milk when we want one is fine: nothing to buy.
  await expect(page.getByTestId("low-list")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^יבשים/, level: 2 })).toBeVisible();

  await page.goto("/");
  await expect(page.locator(".room-inventory .room-live")).toHaveText("הכול במלאי");

  await page.goto("/inventory");
  await page.getByRole("button", { name: "פחות: חלב" }).click();
  await expect(page.getByTestId("low-list")).toContainText("חלב");
  await expect(page.getByTestId("low-list").getByLabel("כמות: חלב")).toHaveText("0");
  await expect(page.getByRole("heading", { name: "צריך לקנות" })).toBeVisible();

  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page.getByTestId("shopping-list")).toHaveText("מוצרי חלב וביציםחלב · שופרסל · ₪7.90");

  await page.goto("/");
  await expect(page.locator(".room-inventory .room-live")).toHaveText("דבר אחד לקנות");

  await page.goto("/inventory");
  await page.getByRole("button", { name: "עוד: חלב" }).click();
  await expect(page.getByTestId("low-list")).toHaveCount(0);
});

test("edit and delete an item (delete asks first)", async ({ page }) => {
  await signIn(page);
  await addItem(page, { name: "קפה", place: "מזווה", amount: "2" });
  await page.getByRole("link", { name: "קפה" }).click();
  await page.getByLabel("שם").fill("קפה טורקי");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("link", { name: "קפה טורקי" })).toBeVisible();

  await page.getByRole("link", { name: "קפה טורקי" }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await expect(page.getByText("קפה טורקי")).toHaveCount(0);
});

test("shows an error for a bad amount and keeps the input", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("מלח");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("כמות").fill("1.234");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר בין 0");
  await expect(page.getByLabel("שם")).toHaveValue("מלח");
});

test("learns how fast an item runs out and puts it on the shopping list", async ({ page }) => {
  await signIn(page);
  const name = `קפה ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  await expect(page.getByTestId("low-list")).toHaveCount(0);

  for (const n of [4, 3, 2]) {
    await page.getByRole("button", { name: `פחות: ${name}` }).click();
    await expect(page.getByLabel(`כמות: ${name}`)).toHaveText(String(n));
  }

  const low = page.getByTestId("low-list");
  await expect(low).toContainText(name);
  await expect(low).toContainText(/ייגמר|נגמר/);

  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(name);

  await page.goto("/inventory");
  await page.getByRole("link", { name }).click();
  await expect(page.getByTestId("rate")).toContainText("קצב: ~");

  // Clean up so the home count stays stable for other tests.
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
});

test("units: flour in kg goes on the shopping list with its unit", async ({ page }) => {
  await signIn(page);
  const name = `קמח ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "ק״ג", amount: "2", want: "1" });
  await expect(page.getByLabel(`כמות: ${name}`)).toHaveText("2 ק״ג");

  await page.getByRole("button", { name: `פחות: ${name}` }).click();
  await expect(page.getByLabel(`כמות: ${name}`)).toHaveText("1 ק״ג");
  await page.getByRole("button", { name: `פחות: ${name}` }).click();
  await expect(page.getByTestId("low-list").getByLabel(`כמות: ${name}`)).toHaveText("0 ק״ג");

  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(`${name} 1 ק״ג`);

  // Clean up: other tests share the data and expect nothing to buy.
  await page.goto("/inventory");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
});

test("units: decimals and grams step by 100", async ({ page }) => {
  await signIn(page);
  const name = `סוכר ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "גרם", amount: "250", want: "0,5" });
  await expect(page.getByLabel(`כמות: ${name}`)).toHaveText("250 גרם");
  await page.getByRole("button", { name: `פחות: ${name}` }).click();
  await expect(page.getByLabel(`כמות: ${name}`)).toHaveText("150 גרם");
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
  await expect(categories.getByRole("radio", { name: "מוצרי חלב וביצים" })).toBeChecked();
  await categories.getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("שם").fill(cheese);
  await expect(categories.getByRole("radio", { name: "אחר" })).toBeChecked();

  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים", amount: "0" });
  await addItem(page, { name: cheese, place: "מקרר", category: "מוצרי חלב וביצים", amount: "0" });
  await addItem(page, { name: soap, place: "מזווה", category: "ניקיון", amount: "0" });

  // By category (default): two groups with counts.
  const dairy = page.getByTestId("low-list");
  await expect(dairy).toContainText(milk);
  await page.getByRole("link", { name: "רשימת קניות" }).click();
  const list = page.getByTestId("shopping-list");
  await expect(list.getByRole("heading", { level: 2 })).toHaveText(["מוצרי חלב וביצים", "ניקיון"]);
  await expect(list.locator("section").first()).toContainText(milk);
  await expect(list.locator("section").first()).toContainText(cheese);
  await expect(list.locator("section").last()).toContainText(soap);

  // Put them in stock, so they show in the groups below "צריך לקנות".
  await page.goto("/inventory");
  for (const name of [milk, cheese, soap]) {
    await page.getByRole("button", { name: `עוד: ${name}` }).click();
    await expect(page.getByLabel(`כמות: ${name}`)).toHaveText("1");
  }
  await expect(page.getByRole("heading", { name: /^מוצרי חלב וביצים \(\d+\)$/, level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^ניקיון \(\d+\)$/, level: 2 })).toBeVisible();

  // By place, and the choice sticks after a reload.
  await page.getByRole("button", { name: "לפי מקום" }).click();
  await expect(page.getByRole("button", { name: "לפי מקום" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: /^מקרר \(\d+\)$/, level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^מזווה \(\d+\)$/, level: 2 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "לפי מקום" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "לפי קטגוריה" }).click();
  await expect(page.getByRole("button", { name: "לפי קטגוריה" })).toHaveAttribute("aria-pressed", "true");

  // Clean up so other tests see a stable list.
  for (const name of [milk, cheese, soap]) {
    await page.getByRole("link", { name }).click();
    await page.getByRole("button", { name: "מחיקת פריט" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(page).toHaveURL(/\/inventory$/);
  }
});

test("form: have and need boxes match and line up", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  const have = page.getByLabel("כמות");
  const need = page.getByLabel("כמה צריך שיהיה בבית");
  const [a, b] = await Promise.all([have.boundingBox(), need.boundingBox()]);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
  expect(Math.abs(a!.height - b!.height)).toBeLessThan(1);
  const size = (el: Element) => getComputedStyle(el).fontSize;
  expect(await have.evaluate(size)).toBe(await need.evaluate(size));
});
