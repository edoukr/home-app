import { expect, test, type Page } from "@playwright/test";
import { pickCategory, shot, signIn, uid, fillNeed, needTick, setCount, pickState } from "./helpers";

async function addItem(page: Page, f: { name: string; place: string; category?: string; amount?: string; unit?: string; want?: string; counted?: boolean; price?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: f.place }).check();
  await pickCategory(page, f.category ?? "אחר");
  await page.getByText("עוד פרטים").click();
  if (f.unit) await page.getByRole("radio", { name: f.unit }).check();
  if (f.counted !== undefined) await page.getByRole("radio", { name: f.counted ? "כן" : "לא, רק יש / נגמר" }).check();
  if (f.counted !== false) await page.getByLabel("יש עכשיו", { exact: true }).fill(f.amount ?? "1");
  if (f.want && f.counted !== false) await fillNeed(page, f.want);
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

/** A view button ("לפי קטגוריה" / "לפי חנות") in the kitchen "⋯" sheet; opens the sheet if it is closed. */
async function viewButton(page: Page, name: string) {
  const sheet = page.getByTestId("sheet");
  if (!(await sheet.isVisible())) await page.getByTestId("room-more").click();
  return sheet.getByRole("button", { name });
}

const row = (page: Page, name: string) => page.locator(".inv-item", { has: page.getByRole("link", { name, exact: true }) });
const chip = (page: Page, name: string) => row(page, name).getByTestId("stock-chip");
const menuButton = (page: Page, name: string) => page.getByRole("button", { name: `פעולות: ${name}`, exact: true });
/** "קניתי": untick what other specs put on the list, keep only ours, set what we bought and save. */
async function buy(page: Page, lines: Record<string, string | null>) {
  await page.goto("/inventory?mode=bought");
  const list = page.getByTestId("bought-list");
  for (const box of await list.getByRole("checkbox").all()) await box.uncheck();
  for (const [name, qty] of Object.entries(lines)) {
    if (!(await list.getByRole("checkbox", { name: `קניתי: ${name}`, exact: true }).count())) {
      await page.getByLabel("קניתי עוד משהו").fill(name);
      await page.getByRole("button", { name: "הוספה", exact: true }).click();
    }
    await list.getByRole("checkbox", { name: `קניתי: ${name}`, exact: true }).check();
    if (qty !== null) await list.getByLabel(`כמה קניתי: ${name}`, { exact: true }).fill(qty);
  }
  await page.getByRole("button", { name: /^עדכון המלאי/ }).click();
  await expect(page.getByTestId("bought-toast")).toBeVisible();
}

test("add items, count one to 0, see it on the lists and the home room, then buy it", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const rice = `אורז ${id}`;
  const milk = `חלב ${id}`;
  const soap = `סבון כלים ${id}`;
  await addItem(page, { name: rice, place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: "3" });
  await addItem(page, { name: milk, place: "מקרר", category: "מוצרי חלב וביצים", amount: "1", price: "7.9" });
  await addItem(page, { name: soap, place: "ניקיון", category: "ניקיון", amount: "4", want: "2" });

  // Every row shows its amount and what we need; nothing to buy yet. No buttons that change amounts on the row.
  await expect(chip(page, milk)).toHaveText("1 יח׳");
  await expect(chip(page, milk)).not.toHaveClass(/inv-chip-low/);
  // No small line under the name: the chip says it.
  await expect(row(page, milk).locator(".inv-sub")).toHaveCount(0);
  await expect(chip(page, soap)).toHaveText("4 יח׳");
  await expect(row(page, milk).getByRole("button", { name: /^(קניתי|נגמר|עוד|פחות)/ })).toHaveCount(0);

  // Other specs' items share the store, so only check the room shows a stock line.
  await page.goto("/");
  await expect(page.locator(".room-kitchen .room-live")).toHaveText(/במלאי|להיגמר|חסר/);

  await setCount(page, milk, "0");
  await page.goto("/inventory");
  await expect(chip(page, milk)).toHaveText("0 יח׳");
  await expect(chip(page, milk)).toHaveClass(/inv-chip-low/);
  await shot(page, "kitchen-ran-out");
  // No separate "to buy" section and no summary tile: the item stays in its group, the קניות tab has the list.
  await expect(page.getByRole("heading", { name: "צריך לקנות" })).toHaveCount(0);
  await expect(page.getByTestId("tile-out")).toHaveCount(0);

  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(milk);
  await page.goto("/");
  await expect(page.locator(".room-kitchen .room-live")).toContainText("חסר:");

  // "קניתי": it is ticked with what was missing; buying 2 adds 2.
  await page.goto("/inventory?mode=bought");
  const list = page.getByTestId("bought-list");
  await expect(list.getByRole("checkbox", { name: `קניתי: ${milk}`, exact: true })).toBeChecked();
  await expect(list.getByLabel(`כמה קניתי: ${milk}`, { exact: true })).toHaveValue("1");
  await shot(page, "kitchen-bought");
  await buy(page, { [milk]: "2" });
  await expect(page.getByTestId("bought-toast")).toContainText("פריט אחד עודכן במלאי");
  await expect(chip(page, milk)).toHaveText("2 יח׳");
  await expect(chip(page, milk)).not.toHaveClass(/inv-chip-low/);
  // Undo puts it back.
  await page.getByTestId("bought-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(chip(page, milk)).toHaveText("0 יח׳");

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

test("ספירה: type amounts, Enter moves on, a bad number says so", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const oil = `שמן ${id}`;
  const flour = `קמח ${id}`;
  await addItem(page, { name: oil, place: "מזווה", amount: "1", want: "2" });
  await addItem(page, { name: flour, place: "מזווה", unit: "ק״ג", amount: "1" });
  await expect(chip(page, oil)).toHaveClass(/inv-chip-low/);

  await page.goto("/inventory?mode=count");
  await expect(page.getByRole("link", { name: "ספירה" })).toHaveAttribute("aria-current", "page");
  const box = page.getByLabel(`כמה יש: ${oil}`, { exact: true });
  await expect(box).toHaveValue("1");
  await expect(box).toHaveAttribute("inputmode", "decimal");
  await expect(page.locator(".inv-qty", { has: page.getByLabel(`כמה יש: ${flour}`, { exact: true }) })).toContainText("ק״ג");
  await shot(page, "kitchen-count");
  await setCount(page, oil, "2");
  await expect(box).not.toBeFocused();
  await setCount(page, flour, "1,5");
  await page.getByLabel(`כמה יש: ${oil}`, { exact: true }).fill("abc");
  await page.getByLabel(`כמה יש: ${oil}`, { exact: true }).press("Enter");
  await expect(page.locator(".inv-qty-wrap .field-error")).toContainText("כמות בין 0");
  await page.getByLabel(`כמה יש: ${oil}`, { exact: true }).fill("12.345");
  await page.getByLabel(`כמה יש: ${oil}`, { exact: true }).press("Enter");
  await expect(page.locator(".inv-qty-wrap .field-error")).toContainText("עד שתי ספרות אחרי הנקודה");

  await page.goto("/inventory");
  await expect(chip(page, oil)).toHaveText("2 יח׳");
  await expect(chip(page, oil)).not.toHaveClass(/inv-chip-low/);
  await expect(chip(page, flour)).toHaveText("1.5 ק״ג");
  for (const name of [oil, flour]) await removeItem(page, name);
});

test("ספירה: a typed amount saves without leaving the box, and when the page is hidden", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const rice = `אורז ${id}`;
  const salt = `מלח ${id}`;
  await addItem(page, { name: rice, place: "מזווה", amount: "1" });
  await addItem(page, { name: salt, place: "מזווה", amount: "1" });
  await page.goto("/inventory?mode=count");
  // Typing only: no Enter, no blur. The pause after typing saves it.
  const riceBox = page.getByLabel(`כמה יש: ${rice}`, { exact: true });
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/inventory"),
    riceBox.fill("5"),
  ]);
  // A phone back gesture or app switch fires pagehide, not blur.
  const saltBox = page.getByLabel(`כמה יש: ${salt}`, { exact: true });
  await saltBox.fill("4");
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/inventory"),
    page.evaluate(() => window.dispatchEvent(new Event("pagehide"))),
  ]);
  await page.goto("/inventory");
  await expect(chip(page, rice)).toHaveText("5 יח׳");
  await expect(chip(page, salt)).toHaveText("4 יח׳");
  for (const name of [rice, salt]) await removeItem(page, name);
});

test("menu: 'צריך לקנות' puts an item on the list; unticking a low one holds until it changes", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const full = `קפה ${id}`;
  const low = `תה ${id}`;
  await addItem(page, { name: full, place: "מזווה", amount: "3", want: "1" });
  await addItem(page, { name: low, place: "מזווה", amount: "0", want: "1" });
  await expect(await needTick(page, full)).not.toBeChecked();
  await shot(page, "kitchen-row-menu");
  await (await needTick(page, full)).check();
  await expect(chip(page, full)).toHaveClass(/inv-chip-low/);
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(full);

  await page.goto("/inventory");
  await expect(await needTick(page, low)).toBeChecked();
  await (await needTick(page, low)).uncheck();
  await expect(chip(page, low)).not.toHaveClass(/inv-chip-low/);
  await expect(row(page, low)).not.toContainText("ברשימה");
  await page.reload();
  await expect(chip(page, low)).not.toHaveClass(/inv-chip-low/);
  // A new count and it is back on the list.
  await setCount(page, low, "0.5");
  await page.goto("/inventory");
  await expect(chip(page, low)).toHaveClass(/inv-chip-low/);

  for (const name of [full, low]) await removeItem(page, name);
});

test("not counted: pick יש / נגמר בקרוב / נגמר in ספירה; the chip shows it in color", async ({ page }) => {
  await signIn(page);
  const name = `מלח ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", counted: false });
  await expect(chip(page, name)).toHaveText("יש");
  await expect(chip(page, name)).toHaveClass(/inv-chip-have/);

  await page.goto("/inventory?mode=count");
  const states = page.getByRole("group", { name: `מצב: ${name}`, exact: true });
  await expect(states.getByRole("button", { name: "יש", exact: true })).toHaveAttribute("aria-pressed", "true");
  await pickState(page, name, "נגמר");
  await expect(states.getByRole("button", { name: "נגמר", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveText("נגמר");
  await expect(chip(page, name)).toHaveClass(/inv-chip-low/);
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(name);

  // Off the list by hand: the chip keeps its state color.
  await page.goto("/inventory");
  await (await needTick(page, name)).uncheck();
  await expect(chip(page, name)).toHaveClass(/inv-chip-soon/);
  await pickState(page, name, "יש");
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveText("יש");

  await removeItem(page, name);
});

test("suggestions: 'אולי נגמר?' can add to the list or hide", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const add = `פסטה ${id}`;
  const skip = `אורז ${id}`;
  for (const name of [add, skip]) await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);

  // Using 3 quickly teaches the rate: 2 left runs out within days, but it is above צריך, so it is only a suggestion.
  for (const name of [add, skip]) for (const n of ["4", "3", "2"]) await setCount(page, name, n);
  await page.goto("/inventory");
  const maybe = page.getByTestId("maybe-list");
  await expect(page.getByRole("heading", { name: "אולי נגמר?" })).toBeVisible();
  await expect(maybe).toContainText(add);
  await expect(maybe).toContainText(skip);
  // Search comes first: above the suggestions.
  const searchY = (await page.getByRole("searchbox", { name: "חיפוש במלאי" }).boundingBox())!.y;
  expect(searchY).toBeLessThan((await maybe.boundingBox())!.y);
  await shot(page, "pantry-search-first");
  await expect(chip(page, add)).not.toHaveClass(/inv-chip-low/);

  await page.getByRole("button", { name: `הוסף לרשימה: ${add}` }).click();
  await expect(chip(page, add)).toHaveClass(/inv-chip-low/);
  await expect(maybe).not.toContainText(add);
  const toast = page.getByTestId("suggestion-toast");
  await expect(toast).toContainText(`נוסף לרשימה: ${add}`);
  await shot(page, "pantry-maybe-toast");

  // Undo: off the list, and the suggestion is back.
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(toast).toHaveCount(0);
  await expect(page.getByTestId("maybe-list")).toContainText(add);
  await expect(chip(page, add)).not.toHaveClass(/inv-chip-low/);
  await page.getByRole("button", { name: `הוסף לרשימה: ${add}` }).click();
  await expect(chip(page, add)).toHaveClass(/inv-chip-low/);

  await page.getByRole("button", { name: `לא צריך: ${skip}` }).click();
  await expect(toast).toContainText(`לא נציע את ${skip} השבוע`);
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("maybe-list")).toContainText(skip);
  await page.getByRole("button", { name: `לא צריך: ${skip}` }).click();
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("maybe-list")).toHaveCount(0);
  await expect(chip(page, skip)).not.toHaveClass(/inv-chip-low/);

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
  for (const n of ["4", "3", "2"]) await setCount(page, name, n);
  await page.goto("/inventory");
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

test("undo after the other phone added the same name skips it with a note", async ({ page, context }) => {
  await signIn(page);
  const name = `נוטלה ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "1" });
  await removeItem(page, name);
  // The other phone adds the same item again while the toast is still up.
  const other = await context.newPage();
  await addItem(other, { name, place: "מזווה", amount: "1" });
  await other.close();
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("undo-note")).toContainText(`כבר במלאי: ${name}`);
  await shot(page, "inventory-undo-name-taken");
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(1);
});

test("taking back a fresh + is not learned as use",async ({ page }) => {
  await signIn(page);
  const name = `דבש ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "2", want: "1" });
  for (const n of ["3", "2", "3", "2", "3", "2"]) await setCount(page, name, n);
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByTestId("rate")).toContainText("עוד לומדים");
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
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toBeHidden();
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
  await page.getByLabel("יש עכשיו", { exact: true }).fill("1.234");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר בין 0");
  await expect(page.getByLabel("שם")).toHaveValue("מלח");
});

test("fixing a wrong amount keeps 'עוד פרטים' open (#1750)", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(`נוטלה ${uid()}`);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "אחר" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("-1");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר בין 0");
  await page.getByRole("textbox", { name: /^יש עכשיו/ }).fill("1");
  await expect(page.locator(".field-error")).toHaveCount(0);
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toBeVisible();
  await expect(page.getByLabel("משלימים עד")).toBeVisible();
});

test("a failed save keeps the picked place, unit and category, and saves them", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  const name = `יוגורט ${uid()}`;
  await page.getByLabel("שם").fill(name);
  await pickCategory(page, "מוצרי חלב וביצים");
  const place = page.getByRole("group", { name: "מקום" });
  await place.getByRole("radio", { name: "מקרר" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByRole("radio", { name: "גרם" }).check();
  await page.getByRole("group", { name: "לספור כמויות?" }).getByRole("radio", { name: "כן" }).check();
  await page.getByLabel("מחיר (₪, לא חובה)").fill("abc");
  await page.getByLabel("יש עכשיו", { exact: true }).fill("500");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error").first()).toBeVisible();
  await expect(place.getByRole("radio", { name: "מקרר" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "גרם" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "מוצרי חלב וביצים" })).toBeChecked();
  await page.getByLabel("מחיר (₪, לא חובה)").fill("7");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/added=/);
  await page.goto("/inventory");
  await page.getByText(name).first().click();
  await expect(page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "גרם" })).toBeChecked();
  await expect(page.getByRole("group", { name: "קטגוריה" }).getByText("קטגוריה: מוצרי חלב וביצים")).toBeVisible();
});

test("the form: counting follows the unit until you choose, and hides the amounts", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByText("עוד פרטים").click();
  const counted = page.getByRole("group", { name: "לספור כמויות?" });
  await expect(counted.getByRole("radio", { name: "כן" })).toBeChecked();
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toBeVisible();

  await page.getByRole("radio", { name: "גרם" }).check();
  await expect(counted.getByRole("radio", { name: "לא, רק יש / נגמר" })).toBeChecked();
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toHaveCount(0);

  await page.getByRole("radio", { name: "ליטר" }).check();
  await expect(counted.getByRole("radio", { name: "כן" })).toBeChecked();

  // After a choice by hand, the unit stops deciding.
  await counted.getByRole("radio", { name: "לא, רק יש / נגמר" }).check();
  await page.getByRole("radio", { name: "ק״ג" }).check();
  await expect(counted.getByRole("radio", { name: "לא, רק יש / נגמר" })).toBeChecked();
});

test("units: flour in kg goes on the shopping list with its unit", async ({ page }) => {
  await signIn(page);
  const name = `קמח ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "ק״ג", amount: "3", want: "2" });
  await expect(chip(page, name)).toHaveText("3 ק״ג");
  await setCount(page, name, "0");
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveText("0 ק״ג");

  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(`${name} 2 ק״ג`);

  await removeItem(page, name);
});

test("units: counted grams take a typed amount, no stepping", async ({ page }) => {
  await signIn(page);
  const name = `סוכר ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", unit: "גרם", counted: true, amount: "250", want: "500" });
  await expect(chip(page, name)).toHaveText("250 גרם");
  await setCount(page, name, "1300");
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveText("1,300 גרם");
  await removeItem(page, name);
});

test("the edit page shows how fast an item is used", async ({ page }) => {
  await signIn(page);
  const name = `דבש ${Date.now()}`;
  await addItem(page, { name, place: "מזווה", amount: "5", want: "1" });
  for (const n of ["4", "3", "2"]) await setCount(page, name, n);
  await page.goto("/inventory");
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
  for (const name of [milk, cheese, soap]) await setCount(page, name, "1");
  await page.goto("/inventory");
  for (const name of [milk, cheese, soap]) await expect(chip(page, name)).not.toHaveClass(/inv-chip-low/);
  await expect(page.getByRole("heading", { name: /^מוצרי חלב וביצים \(\d+\)$/, level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^ניקיון \(\d+\)$/, level: 2 })).toBeVisible();

  // By store, and the choice sticks after a reload. The choice lives in the kitchen "⋯" sheet.
  await viewButton(page, "לפי חנות").then((b) => b.click());
  await expect(await viewButton(page, "לפי חנות")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "לפי מקום" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^בלי חנות \(\d+\)$/, level: 2 })).toBeVisible();
  await expect(await viewButton(page, "לפי חנות")).toHaveAttribute("aria-pressed", "true");
  await (await viewButton(page, "לפי קטגוריה")).click();
  await expect(await viewButton(page, "לפי קטגוריה")).toHaveAttribute("aria-pressed", "true");

  // An old cookie value falls back to category.
  await page.context().addCookies([{ name: "inventory-view", value: "place", url: page.url() }]);
  await page.reload();
  await expect(await viewButton(page, "לפי קטגוריה")).toHaveAttribute("aria-pressed", "true");

  for (const name of [milk, cheese, soap]) await removeItem(page, name);
});

test("form: צריך and משלימים עד boxes match and line up", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByText("עוד פרטים").click();
  const have = page.getByLabel("צריך", { exact: true });
  const need = page.getByLabel("משלימים עד", { exact: true });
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
  await page.getByLabel("יש עכשיו", { exact: true }).fill("5");
  await page.getByLabel("הערה (מותג, אחוזים… לא חובה)").fill("מריר 70%");

  // The other phone deletes it meanwhile.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(other.getByTestId("delete-toast")).toBeVisible();
  await other.close();

  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("gone")).toContainText("הפריט נמחק בינתיים");
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("הערה (מותג, אחוזים… לא חובה)")).toHaveValue("מריר 70%");
  await shot(page, "item-deleted-meanwhile");
  await page.getByRole("button", { name: "להוסיף אותו מחדש" }).click();
  await expect(page).toHaveURL(/\/inventory(\?saved=|$)/);
  await expect(page.getByTestId("saved-toast")).toContainText(name);
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page.getByLabel("יש עכשיו", { exact: true })).toHaveValue("5");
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
  await (await needTick(page, names[0])).check();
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
  await expect(page.getByRole("button", { name: "מחיקה (0)", exact: true })).toBeDisabled();
  await expect(page.getByTestId("bottom-action")).toHaveCount(0);
  await page.getByRole("checkbox", { name: `בחירה: ${names[0]}` }).check();
  await page.getByRole("checkbox", { name: `בחירה: ${names[1]}` }).check();
  await expect(page.getByTestId("picked-count")).toHaveText("נבחרו 2 פריטים");
  await shot(page, "inventory-select");

  // Up to 5 items delete at once, with an undo toast.
  await page.getByRole("button", { name: "מחיקה (2)", exact: true }).click();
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
  await page.getByRole("button", { name: "מחיקה (3)", exact: true }).click();
  await expect(page.getByTestId("no-match")).toBeVisible();
});

test("one button at the bottom in every mode", async ({ page }) => {
  await signIn(page);
  const name = `כפתור תחתון ${Date.now()}`;
  await addItem(page, { name, place: "מזווה" });
  for (const mode of ["", "?mode=count"]) {
    await page.goto(`/inventory${mode}`);
    await expect(page.getByTestId("bottom-action")).toHaveText("+ פריט");
  }
  await page.goto("/inventory?mode=bought");
  await expect(page.getByTestId("bottom-action")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^עדכון המלאי \(\d+\)$/ })).toBeVisible();
  await page.goto("/inventory");
  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await expect(page.getByRole("button", { name: "מחיקה (0)", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "סיום בחירה" }).click();
  await expect(page.getByTestId("bottom-action")).toHaveText("+ פריט");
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
  await page.getByRole("button", { name: "מחיקה (6)", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "אישור מחיקה" })).toContainText("למחוק 6 פריטים?");
  // Bulk delete can be undone, so the confirm must not say it cannot.
  await expect(page.getByRole("alertdialog")).not.toContainText("אי אפשר לבטל");
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(page.getByRole("checkbox", { name: `בחירה: ${names[0]}` })).toBeVisible();
  await page.getByRole("button", { name: "מחיקה (6)", exact: true }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("delete-toast")).toContainText("נמחקו 6 פריטים");
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("link", { name: names[5], exact: true })).toBeVisible();
  // Clean up.
  await page.getByRole("button", { name: "בחירה", exact: true }).click();
  await page.getByRole("button", { name: "בחירת הכול" }).click();
  await page.getByRole("button", { name: "מחיקה (6)", exact: true }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("no-match")).toBeVisible();
});

test("edit page: צריך and משלימים עד; below צריך it goes on the list and buys up to משלימים עד", async ({ page }) => {
  await signIn(page);
  const name = `ביצים ${Date.now()}`;
  await addItem(page, { name, place: "מקרר", amount: "5" });
  await page.getByRole("link", { name, exact: true }).first().click();
  // The edit page opens with the details shown.
  await page.getByLabel("צריך", { exact: true }).fill("4");
  await page.getByLabel("משלימים עד", { exact: true }).fill("12");
  await shot(page, "inventory-edit-need");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory(\?|$)/);
  await expect(chip(page, name)).not.toHaveClass(/inv-chip-low/);
  await setCount(page, name, "2");
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveClass(/inv-chip-low/);
  // It buys up to משלימים עד: the shopping list line says how many.
  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: `${name} ×10` })).toBeVisible();
  await page.goto("/inventory");

  // צריך above משלימים עד is refused.
  await page.getByRole("link", { name, exact: true }).first().click();
  // The edit page opens with the details shown.
  await page.getByLabel("צריך", { exact: true }).fill("20");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("משלימים עד");
  await removeItem(page, name);
});

test("menu: copy to a new item, and delete with an undo", async ({ page }) => {
  await signIn(page);
  const name = `גבינה ${Date.now()}`;
  const copy = `${name} עותק`;
  await addItem(page, { name, place: "מקרר", category: "מוצרי חלב וביצים", unit: "ק״ג", amount: "2", want: "3" });
  await menuButton(page, name).click();
  await page.getByRole("group", { name: `פעולות: ${name}`, exact: true }).getByRole("link", { name: "העתקה לפריט חדש" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?copy=/);
  // A reload starts a fresh trail, so the save replaces the form (and shows its toast) instead of stepping back.
  await page.reload();
  await expect(page.getByLabel("שם")).toHaveValue("");
  await page.getByText("עוד פרטים").click();
  await expect(page.getByRole("radio", { name: "ק״ג" })).toBeChecked();
  await expect(page.getByLabel("משלימים עד", { exact: true })).toHaveValue("3");
  await page.getByLabel("שם").fill(copy);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory(\?|$)/);
  await expect(chip(page, copy)).toHaveText("2 ק״ג");
  // The save says what happened and the list shows the row (#1094).
  await expect(page.getByTestId("saved-toast")).toHaveText(new RegExp(`נשמר: ${copy}`));
  await expect(page.getByRole("link", { name: copy, exact: true })).toBeInViewport();
  await shot(page, "pantry-saved-toast");

  await menuButton(page, copy).click();
  await page.getByRole("group", { name: `פעולות: ${copy}`, exact: true }).getByRole("button", { name: "מחיקה" }).click();
  await expect(page.getByTestId("delete-toast")).toContainText(copy);
  await expect(page.getByRole("link", { name: copy, exact: true })).toHaveCount(0);
  await page.getByTestId("delete-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("link", { name: copy, exact: true })).toBeVisible();
  for (const n of [name, copy]) await removeItem(page, n);
});

test("a count at or above 'צריך' takes a hand-marked item off the shopping list", async ({ page }) => {
  await signIn(page);
  const eggs = `ביצים ${Date.now()}`;
  await addItem(page, { name: eggs, place: "מזווה", amount: "3", want: "1" });
  await (await needTick(page, eggs)).check();
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).toContainText(eggs);

  await setCount(page, eggs, "4");
  await page.goto("/inventory");
  await expect(await needTick(page, eggs)).not.toBeChecked();
  await page.getByRole("button", { name: "קניות", exact: true }).click();
  await expect(page.getByTestId("shopping-list")).not.toContainText(eggs);
  await removeItem(page, eggs);
});

test("קניתי: a new name that starts like a pantry item is a new row, not that item", async ({ page }) => {
  await signIn(page);
  const base = `גבינה ${uid()}`;
  const existing = `${base} צהובה`;
  await addItem(page, { name: existing, place: "מקרר", amount: "2" });
  await page.goto("/inventory?mode=bought");
  const list = page.getByTestId("bought-list");
  await page.getByLabel("קניתי עוד משהו").fill(base);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(list.getByLabel(`כמה קניתי: ${base}`, { exact: true })).toBeVisible();
  await expect(list.getByRole("checkbox", { name: `קניתי: ${existing}`, exact: true })).toHaveCount(0);
  await page.goto("/inventory");
  await removeItem(page, existing);
});

test("קניתי: a name that is not in the pantry becomes a new item", async ({ page }) => {
  await signIn(page);
  const name = `אבוקדו ${uid()}`;
  await page.goto("/inventory?mode=bought");
  const list = page.getByTestId("bought-list");
  await page.getByLabel("קניתי עוד משהו").fill(name);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByText("אין פריט כזה במלאי")).toHaveCount(0);
  await expect(list.getByText("חדש ·").last()).toBeVisible();
  await list.getByLabel(`כמה קניתי: ${name}`, { exact: true }).fill("4");
  await shot(page, "kitchen-bought-new");
  await page.getByRole("button", { name: /^עדכון המלאי/ }).click();
  await expect(page.getByTestId("bought-toast")).toBeVisible();
  await page.goto("/inventory");
  await expect(chip(page, name)).toHaveText("4 יח׳");
  await removeItem(page, name);
});

test("ספירה: Enter scrolls the next box above the fixed '+ פריט' button", async ({ page }) => {
  await signIn(page);
  const id = uid();
  const first = `אאא ${id}`;
  const second = `אאב ${id}`;
  await addItem(page, { name: first, place: "מזווה", amount: "1" });
  await addItem(page, { name: second, place: "מזווה", amount: "1" });
  await page.goto("/inventory?mode=count");
  const a = page.getByLabel(`כמה יש: ${first}`, { exact: true });
  const b = page.getByLabel(`כמה יש: ${second}`, { exact: true });
  // Park the first box just above the button, so the next one sits right under it.
  await a.evaluate((el) => {
    const bar = document.querySelector(".bottom-action")!.getBoundingClientRect();
    window.scrollBy(0, el.getBoundingClientRect().bottom - bar.top + 4);
  });
  await a.focus();
  await a.press("Enter");
  await expect(b).toBeFocused();
  const barTop = (await page.locator(".bottom-action").boundingBox())!.y;
  await expect
    .poll(async () => {
      const box = (await b.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(barTop);
  await removeItem(page, first);
  await removeItem(page, second);
});

test("a tick on an item the other phone just deleted says so and can add it to the list", async ({ page, browser }) => {
  await signIn(page);
  const name = `סודה ${uid()}`;
  await addItem(page, { name, place: "מקרר", counted: false });
  await page.goto("/inventory");
  await menuButton(page, name).click();
  // The other phone deletes it while this menu is open.
  const other = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await signIn(other);
  await removeItem(other, name);
  await other.close();
  await page.getByRole("checkbox", { name: "צריך לקנות" }).check();
  await expect(page.getByTestId("row-gone")).toContainText(`${name} נמחק בינתיים`);
  await shot(page, "inventory-row-gone");
  await page.getByRole("button", { name: "להוסיף לרשימה" }).click();
  await expect(page.getByTestId("row-gone")).toHaveCount(0);
  await page.goto("/inventory/shopping");
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});

test("a long item name stops at 2 lines and keeps the chip and ⋯ at 320px (#1725)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  const name = `${uid()} שמן זית כתית מעולה מהדורה מיוחדת בבקבוק זכוכית כהה`;
  await addItem(page, { name, place: "מזווה", amount: "5" });
  const r = row(page, name);
  await expect(r).toBeVisible();
  const link = await r.getByRole("link", { name, exact: true }).boundingBox();
  const more = await r.getByRole("button", { name: `פעולות: ${name}` }).boundingBox();
  const c = await chip(page, name).boundingBox();
  expect(link!.height).toBeLessThanOrEqual(2 * 26 + 2);
  expect(more!.width).toBeGreaterThanOrEqual(44);
  expect(c!.width).toBeGreaterThanOrEqual(44);
  expect((await r.boundingBox())!.height).toBeLessThan(100);
});
