import { expect, test } from "@playwright/test";
import { pickCategory, shot, signIn, openAdd, uid } from "./helpers";

test("plan a meal with guests: dishes, pantry matches, shopping list", async ({ page }) => {
  await signIn(page);

  // The pantry has tahini.
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("טחינה");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("2");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  // The meals tab starts empty.
  await page.goto("/meals");
  await expect(page.getByRole("heading", { name: "מטבח" })).toBeVisible();
  await expect(page.locator("header.room-header p")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ארוחות" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "+ ארוחה", exact: true }).click();

  // Create: name, our own date text, time, guests.
  await page.getByLabel("שם הארוחה").fill("ארוחת שישי");
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await expect(page.getByRole("heading", { name: "ארוחת שישי" })).toBeVisible();
  await expect(page.getByText(/11\/12\/2036 · 20:00 · 8 אנשים/)).toBeVisible();

  // Two dishes.
  const addDish = async (name: string, ingredients: string) => {
    await openAdd(page, "+ מנה");
    await page.getByLabel("שם המנה").fill(name);
    await page.getByLabel(/מרכיבים/).fill(ingredients);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
  };
  await addDish("סלט ירקות", "מלפפון\nעגבניות");
  await addDish("חומוס", "חומוס יבש, טחינה");

  // Pantry matches: tahini is in stock, the rest need buying.
  await expect(page.getByRole("checkbox", { name: "טחינה", exact: true })).not.toBeChecked();
  // The pantry amount is shown next to the ingredient (#370).
  await expect(page.getByTestId("pantry-טחינה")).toContainText("יש 2");
  await expect(page.getByRole("checkbox", { name: "מלפפון", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "עגבניות", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "חומוס יבש", exact: true })).toBeChecked();

  // Nothing is on the list yet: the missing ones are ticked suggestions with one button.
  await expect(page.getByRole("link", { name: /ברשימה/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "הוספה לרשימה (3)" })).toBeVisible();

  // A tick changes what the button sends.
  await page.getByRole("checkbox", { name: "טחינה", exact: true }).check();
  await expect(page.getByRole("button", { name: "הוספה לרשימה (4)" })).toBeVisible();
  await page.getByRole("checkbox", { name: "טחינה", exact: true }).uncheck();
  await expect(page.getByRole("button", { name: "הוספה לרשימה (3)" })).toBeVisible();
  await shot(page, "meal-page");

  // One tap sends them; the list has them.
  await page.getByRole("button", { name: "הוספה לרשימה (3)" }).click();
  await expect(page.getByRole("button", { name: /הוספה לרשימה/ })).toHaveCount(0);
  await page.getByRole("link", { name: "ברשימה (3) ←" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping/);
  // No separate meal block: the lines sit in their aisle group and say which meal they are for.
  await expect(page.getByText("לארוחת שישי").first()).toBeVisible();
  await expect(page.getByText("ארוחה: ארוחת שישי")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);
  await expect(page.getByText("עגבניות")).toBeVisible();
  await expect(page.getByText("חומוס יבש")).toBeVisible();

  // The row on the tab.
  await page.goto("/meals");
  const row = page.getByRole("link", { name: /ארוחת שישי/ });
  await expect(row).toContainText(/^.*יום [א-ש]׳ 11\/12\/2036 · 20:00 · 8 אנשים/);
  await expect(row).toContainText("3 לקנות");
  // Flat text in the small line: no border (#784).
  await expect(row.getByTestId("meal-status")).toHaveCSS("border-top-width", "0px");
  await expect(row).not.toContainText("אין מנות");
  await shot(page, "meals-list");

  // Delete (asks first) takes the lines off the list.
  await row.click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await expect(page.getByRole("link", { name: /ארוחת שישי/ })).toHaveCount(0);
  await page.goto("/inventory/shopping");
  await expect(page.getByText("לארוחת שישי")).toHaveCount(0);

  // Remove the pantry item again.
  await page.goto("/inventory");
  await page.getByRole("link", { name: "טחינה", exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("meals say 'tomorrow', the form shows the weekday, and home shows the next meal", async ({ page }) => {
  await signIn(page);
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" })
    .format(new Date(Date.now() + 86_400_000))
    .split("-");

  await page.goto("/meals");
  await expect(page.getByRole("heading", { name: "הקרובות" })).toBeVisible();
  await expect(page.getByText("בקרוב", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "+ ארוחה", exact: true }).click();

  await page.getByLabel("שם הארוחה").fill("ארוחת ערב");
  await page.getByLabel("תאריך", { exact: true }).fill(`${d}/${m}/${y}`);
  await expect(page.getByTestId("date-weekday")).toHaveText(/^יום /);
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: "ארוחת ערב" })).toBeVisible();
  await expect(page.locator(".meal-band")).toContainText("מחר · 20:00");
  // Selects are as tall as the text fields.
  const box = await page.locator("select").first().boundingBox();
  if (box) expect(box.height).toBeGreaterThanOrEqual(44);

  await page.goto("/meals");
  await expect(page.getByTestId("meals-upcoming")).toContainText("מחר · 20:00 · 4 אנשים");

  // Home: the kitchen tile names the meal; the tap opens it and back returns home.
  await page.goto("/");
  const tile = page.getByTestId("home-meal");
  await expect(tile).toHaveText("ארוחת ערב · מחר · אין מנות");
  await shot(page, "home-meal");
  await tile.click();
  await expect(page.getByRole("heading", { name: "ארוחת ערב" })).toBeVisible();
  await page.locator("a.back").first().click();
  await expect(page).toHaveURL(/\/$/);

  // Clean up.
  await page.goto("/meals");
  await page.getByRole("link", { name: /ארוחת ערב/ }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await page.goto("/");
  await expect(page.getByTestId("home-meal")).toHaveCount(0);
});

test("amounts: compare with the pantry, put the missing amount on the list, scale with guests", async ({ page }) => {
  await signIn(page);

  // One egg at home.
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("ביצים");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("1");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  // A meal for 6.
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill("ארוחת שישי");
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText(/6 אנשים/)).toBeVisible();

  // The form tells about the amount; the same ingredient in two dishes adds up.
  await expect(page.getByText("אפשר לכתוב כמות לפני או אחרי")).toBeVisible();
  const addDish = async (name: string, ingredients: string) => {
    await openAdd(page, "+ מנה");
    await page.getByLabel("שם המנה").fill(name);
    await page.getByLabel(/מרכיבים/).fill(ingredients);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
  };
  await addDish("שקשוקה", "4 ביצים, 1 ק״ג עגבניות, מלפפון");
  await addDish("עוגת שוקולד", "2 ביצים");
  await expect(page.getByTestId("pantry-ביצים")).toContainText("צריך 6 · יש 1");
  await expect(page.getByRole("checkbox", { name: "ביצים", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "עגבניות", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "מלפפון", exact: true })).toBeChecked();
  await shot(page, "meal-amounts");

  // The list line has the missing amount and the meal, after the confirm.
  await page.getByRole("button", { name: "הוספה לרשימה (3)" }).click();
  await page.getByRole("link", { name: /ברשימה/ }).click();
  await expect(page.getByText("ביצים ×5")).toBeVisible();
  await expect(page.getByText("עגבניות 1 ק״ג")).toBeVisible();

  // Guests 6 -> 8: ask once. "להשאיר" keeps the amounts.
  await page.goto("/meals");
  await page.getByRole("link", { name: /ארוחת שישי/ }).click();
  await page.getByRole("link", { name: "עריכה ←" }).click();
  await expect(page.getByTestId("scale-ask")).toHaveCount(0);
  await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "עוד אדם" }).click();
  const ask = page.getByTestId("scale-ask");
  await expect(ask).toContainText("לעדכן כמויות ל-8 אנשים?");
  await expect(ask).toContainText("4 ← 6");
  await expect(ask).toContainText("1 ק״ג ← 1.3 ק״ג");
  // Rows sit under their dish, so the two egg lines are told apart.
  await expect(ask.getByRole("group", { name: "שקשוקה" })).toContainText("4 ← 6");
  await expect(ask.getByRole("group", { name: "עוגת שוקולד" })).toContainText("2 ← 3");
  await shot(page, "meal-scale-by-dish");
  await ask.getByRole("button", { name: "להשאיר" }).click();
  await expect(page.getByText(/8 אנשים/)).toBeVisible();
  await expect(page.getByTestId("dishes")).toContainText("4 ביצים");

  // Back to 6: ask again, this time update.
  await page.getByRole("link", { name: "עריכה ←" }).click();
  await page.getByRole("button", { name: "פחות אנשים" }).click();
  await page.getByRole("button", { name: "פחות אנשים" }).click();
  await page.getByTestId("scale-ask").getByRole("button", { name: "לעדכן", exact: true }).click();
  await expect(page.getByText(/6 אנשים/)).toBeVisible();
  await expect(page.getByTestId("dishes")).toContainText("3 ביצים");
  await expect(page.getByTestId("dishes")).toContainText("0.8 ק״ג עגבניות");

  // Clean up.
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await page.goto("/inventory");
  await page.getByRole("link", { name: "ביצים", exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("two meals share the pantry: the earlier one uses the stock first (#1026)", async ({ page }) => {
  await signIn(page);
  // Letters only: a number in the name would be read as an amount.
  const tag = String(Date.now()).slice(-5).split("").map((d) => "אבגדהוזחטי"[Number(d)]).join("");
  const lemon = `לימון ${tag}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(lemon);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("2");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  const meal = async (name: string, date: string, ingredients: string) => {
    await page.goto("/meals/new");
    await page.getByLabel("שם הארוחה").fill(name);
    await page.getByLabel("תאריך", { exact: true }).fill(date);
    await page.getByLabel("שעה").fill("20:00");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/meals\/[^/?]+/);
    await openAdd(page, "+ מנה");
    await page.getByLabel("שם המנה").fill("מנה");
    await page.getByLabel(/מרכיבים/).fill(ingredients);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name: "מנה" })).toBeVisible();
  };
  const friday = `ארוחת שישי ${tag}`;
  const pasta = `ערב פסטה ${tag}`;
  await meal(friday, "02/01/2036", `2 ${lemon}`);
  await expect(page.getByRole("checkbox", { name: lemon, exact: true })).not.toBeChecked();
  await meal(pasta, "01/01/2036", `3 ${lemon}`);
  await expect(page.getByRole("checkbox", { name: lemon, exact: true })).toBeChecked();
  await expect(page.getByTestId(`pantry-${lemon}`)).toContainText("צריך 3");
  await page.getByRole("button", { name: "הוספה לרשימה (1)" }).click();
  await expect(page.getByRole("link", { name: "ברשימה (1) ←" })).toBeVisible();

  // Friday sees what the pasta dinner left: nothing.
  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(friday) }).click();
  await expect(page.getByRole("checkbox", { name: lemon, exact: true })).toBeChecked();
  await expect(page.getByTestId(`pantry-${lemon}`)).toContainText("צריך 2");
  await page.getByRole("button", { name: "הוספה לרשימה (1)" }).click();
  await expect(page.getByRole("link", { name: "ברשימה (1) ←" })).toBeVisible();
  await shot(page, "meal-shared-pantry");

  await page.goto("/inventory/shopping");
  // 3 needed in all (5 for both meals, 2 at home), on one line that names both meals.
  await expect(page.getByRole("checkbox", { name: `${lemon} ×3` })).toBeVisible();
  await expect(page.getByText("2 ארוחות").first()).toBeVisible();

  // Clean up.
  await page.goto("/meals");
  for (const name of [friday, pasta]) {
    await page.getByRole("link", { name: new RegExp(name) }).click();
    await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
    await expect(page).toHaveURL(/\/meals(\?|$)/);
  }
  await page.goto("/inventory");
  await page.getByRole("link", { name: lemon, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("a cooking measure only checks the pantry has it (#1593)", async ({ page }) => {
  await signIn(page);
  const tag = String(Date.now()).split("").map((d) => "אבגדהוזחטי"[Number(d)]).join("");
  const flour = `קמח ${tag}`;

  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(flour);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(`עוגה ${tag}`);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("18:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("עוגת שוקולד");
  await page.getByLabel(/מרכיבים/).fill(`2 כוסות ${flour}`);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  const row = page.getByTestId(`pantry-${flour}`);
  await expect(row).toContainText("2 כוסות");
  await expect(row).toContainText("יש");
  await expect(row).not.toContainText("צריך");
  await shot(page, "meal-measure-have");
});

test("amounts written after the name or in words reach the list as amounts", async ({ page }) => {
  await signIn(page);
  // Letters only: a number in the name would be read as an amount.
  const tag = String(Date.now()).split("").map((d) => "אבגדהוזחטי"[Number(d)]).join("");
  const meal = `הדלקת נרות ${tag}`;
  const [oil, eggs, meat, pasta] = [`שמן ${tag}`, `ביצים ${tag}`, `בשר ${tag}`, `פסטה ${tag}`];

  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(meal);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("18:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("סופגניות");
  await page.getByLabel(/מרכיבים/).fill(`${oil} ליטר, ${eggs} x6, חצי קילו ${meat}, 2 חבילות ${pasta}`);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId(`pantry-${oil}`)).toContainText("צריך 1 ליטר");
  await expect(page.getByTestId(`pantry-${eggs}`)).toContainText("צריך 6");
  await expect(page.getByTestId(`pantry-${meat}`)).toContainText("צריך 0.5 ק״ג");
  await expect(page.getByTestId(`pantry-${pasta}`)).toContainText("צריך 2");
  await shot(page, "meal-amounts-any-order");
  await page.getByRole("button", { name: "הוספה לרשימה (4)" }).click();
  await expect(page.getByRole("link", { name: "ברשימה (4) ←" })).toBeVisible();

  await page.goto("/inventory/shopping");
  await expect(page.getByText(`${oil} 1 ליטר`)).toBeVisible();
  await expect(page.getByText(`${eggs} ×6`)).toBeVisible();
  await expect(page.getByText(`${oil} ליטר`, { exact: true })).toHaveCount(0);

  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(meal) }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
});

test("copying dishes twice does not duplicate them", async ({ page }) => {
  await signIn(page);
  const create = async (name: string, date: string) => {
    await page.goto("/meals/new");
    await page.getByLabel("שם הארוחה").fill(name);
    await page.getByLabel("תאריך", { exact: true }).fill(date);
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  };
  const addDish = async (name: string) => {
    await openAdd(page, "+ מנה");
    await page.getByLabel("שם המנה").fill(name);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
  };
  const u = uid();
  const source = `מקור ${u}`;
  await create(source, "01/11/2036");
  for (const d of ["אורז", "סלט", "עוף"]) await addDish(d);
  await create(`יעד ${u}`, "02/11/2036");

  // Pick my own source meal, not whatever other specs left in the list.
  const option = page.getByLabel("מארוחה").locator("option", { hasText: source });
  await page.getByLabel("מארוחה").selectOption(await option.getAttribute("value") as string);
  const copy = page.getByRole("button", { name: "העתקת מנות מארוחה אחרת" });
  await copy.dblclick();
  await expect(page.getByTestId("dishes").getByRole("heading")).toHaveCount(3);
  await copy.click();
  await expect(page.getByTestId("dishes").getByRole("heading")).toHaveCount(3);
});

test("a meal that is over shows the cost first, dishes as text, and no forms", async ({ page }) => {
  await signIn(page);
  const tag = uid();
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(`ערב ישן ${tag}`);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("מנה");
  await page.getByLabel(/מרכיבים/).fill(`עגבניה ${tag}`);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId("dishes")).toContainText(`עגבניה ${tag}`);
  await expect(page.getByRole("button", { name: "הכנה למנה מנה" })).toBeVisible();

  // Move the meal to the past: the page turns into a record.
  await page.getByRole("link", { name: "עריכה ←" }).click();
  await page.getByLabel("תאריך", { exact: true }).fill("28/11/2020");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByLabel("כמה עלתה הארוחה (₪)")).toBeVisible();
  await expect(page.getByTestId("dishes-text")).toContainText(`עגבניה ${tag}`);
  await expect(page.getByTestId("dishes")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "קניות" })).toHaveCount(0);
  await expect(page.getByTestId("ingredients")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "הכנות" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "הבית", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /הוספת משימות הבית/ })).toHaveCount(0);
  await expect(page.getByText("+ מנה")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "עריכה ←" })).toBeVisible();
  await shot(page, "meal-past");

  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
});

test("a past meal with no dishes has no empty dishes heading (#1450)", async ({ page }) => {
  await signIn(page);
  const name = `ארוחה ישנה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("14/12/2020");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("heading", { name: "מנות" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "כמה עלתה" })).toBeVisible();
  await page.getByLabel("כמה עלתה הארוחה (₪)").fill("450.5");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("meal-cost")).toHaveText("עלתה ₪450.50");
  await expect(page.getByRole("heading", { name: "מנות" })).toHaveCount(0);
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
});

test("a pantry item already on the list shows the amount the meal needs (#1447)", async ({ page }) => {
  await signIn(page);
  const tag = String(Date.now()).slice(-5).split("").map((d) => "אבגדהוזחטי"[Number(d)]).join("");
  const tomato = `עגבניות ${tag}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(tomato);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  const name = `ארוחה עם אורחים ${tag}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("שקשוקה");
  await page.getByLabel(/מרכיבים/).fill(`4 ${tomato}, ${tomato} 2`);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByTestId(`pantry-${tomato}`)).toContainText("צריך 6");

  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: `${tomato} ×6` })).toBeVisible();
  await shot(page, "shopping-meal-amount-on-pantry-line");

  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await page.goto("/inventory");
  await page.getByRole("link", { name: tomato, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("empty cost and empty task show a Hebrew error, not the browser bubble (#1770)", async ({ page }) => {
  await signIn(page);
  const tag = uid();
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(`ערב ריק ${tag}`);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);

  await page.getByText("+ הכנה").click();
  const form = page.getByRole("form", { name: "הכנות: משימה חדשה" });
  await form.getByRole("button", { name: "הוספה" }).click();
  await expect(form.getByRole("alert")).toContainText("צריך שם למשימה");
  await form.getByLabel("משימה").fill(`לחתוך ${tag}`);
  await form.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("tasks-prep")).toContainText(`לחתוך ${tag}`);
  await expect(form.getByLabel("משימה")).toHaveValue("");

  await page.getByRole("link", { name: "עריכה ←" }).click();
  await page.getByLabel("תאריך", { exact: true }).fill("28/11/2020");
  await page.getByRole("button", { name: "שמירה" }).click();
  const cost = page.getByRole("form", { name: "עלות הארוחה" });
  await cost.getByRole("button", { name: "שמירה" }).click();
  await expect(cost.getByRole("alert")).toBeVisible();
  await shot(page, "meal-cost-error");
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
});
