import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function addStore(page: Page, name: string) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("radio", { name: "חנות", exact: true }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function addItem(page: Page, f: { name: string; store: string; want: string; note?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("0");
  await page.getByLabel("כמה צריך שיהיה בבית").fill(f.want);
  await page.getByRole("group", { name: "איפה קונים (לא חובה)" }).getByRole("radio", { name: f.store }).check();
  if (f.note) await page.getByLabel("הערה (מותג, אחוזים… לא חובה)").fill(f.note);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
}

async function addProject(page: Page, name: string, buy: string, store: string) {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const list = page.getByTestId("list-buy");
  await list.getByLabel("פריט לקנייה").fill(buy);
  await list.getByLabel("איפה קונים (לא חובה)").selectOption({ label: store });
  await list.getByRole("button", { name: "הוספה" }).click();
  await expect(list.getByText(buy)).toBeVisible();
}

async function cleanup(page: Page, f: { items: string[]; project?: string; store: string }) {
  for (const name of f.items) {
    await page.goto("/inventory");
    const link = page.getByRole("link", { name, exact: true }).first();
    if ((await link.count()) === 0) continue;
    await link.click();
    await page.getByRole("button", { name: "מחיקת פריט" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
  }
  if (f.project) {
    await page.goto("/projects");
    const p = page.getByRole("link", { name: f.project }).first();
    if ((await p.count()) > 0) {
      await p.click();
      await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
      await page.getByRole("button", { name: "כן, למחוק" }).click();
    }
  }
  await page.goto("/settings/stores");
  const store = page.getByRole("link", { name: f.store }).first();
  if ((await store.count()) > 0) {
    await store.click();
    await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
  }
}

const chip = (page: Page, name: string) => page.getByRole("button", { name: `כמות: ${name}`, exact: true });
const line = (page: Page, name: string) => page.getByRole("checkbox", { name });

test("shopping: tick in the store, finish with a sum, stock and expense update, the rest stays", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `שופרסל ${id}`;
  const milk = `חלב ${id}`;
  const eggs = `ביצים ${id}`;
  const project = `מטבח ${id}`;
  const paint = `צבע ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: milk, store, want: "3", note: "3%" });
    await addItem(page, { name: eggs, store, want: "1" });
    await addProject(page, project, paint, store);

    await page.goto("/inventory/shopping");
    const section = page.getByTestId(`store-${store}`);
    await expect(section.getByRole("heading", { name: store, level: 2 })).toBeVisible();
    await expect(section.getByRole("heading", { name: `פרויקט: ${project}`, level: 3 })).toBeVisible();
    await expect(line(page, `${milk} ×3`)).toBeVisible();
    await expect(section).toContainText("3% · הוסיף: Test");
    await expect(section.getByRole("button", { name: /סיימנו קניות/ })).toHaveCount(0);

    // Tick two: struck through, and the ticked item sinks below the open one.
    await line(page, `${milk} ×3`).click();
    await expect(line(page, `${milk} ×3`)).toBeChecked();
    await expect(section.locator(".shop-item").nth(1)).toContainText(milk);
    await line(page, paint).click();
    await expect(line(page, paint)).toBeChecked();
    await expect(section.locator(".shop-item[data-checked='true'] .shop-name").first()).toHaveCSS("text-decoration-line", "line-through");

    // The tick is shared: it is still there after a reload.
    await page.reload();
    await expect(line(page, `${milk} ×3`)).toBeChecked();

    await section.getByRole("button", { name: /סיימנו קניות/ }).click();
    await expect(page.getByText("2 פריטים חוזרים למלאי")).toBeVisible();
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("abc");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator(".field-error")).toContainText("הסכום");
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("87.50");
    await page.getByRole("button", { name: "שמירה" }).click();

    await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
    await expect(section).toContainText(eggs);
    await expect(section).not.toContainText(milk);
    await expect(section).not.toContainText(paint);

    await page.goto("/expenses");
    const expense = page.getByRole("link", { name: /₪87\.50/ }).filter({ hasText: `${store} · קניות: 2 פריטים` });
    await expect(expense).toBeVisible();
    await expect(expense).toContainText("מכולת");

    await page.goto("/inventory");
    await expect(chip(page, milk)).toHaveText("3 מתוך 3");
    await expect(chip(page, eggs)).toHaveText("0 מתוך 1");
    await expect(chip(page, eggs)).toHaveClass(/inv-chip-low/);
  } finally {
    await cleanup(page, { items: [milk, eggs], project, store });
  }
});

test("shopping: add a one-off with one field, tick it away, it never reaches the pantry", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const bulbs = `נורות ${id}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(bulbs);
  await box.press("Enter");
  await expect(line(page, bulbs)).toBeVisible();
  await expect(box).toHaveValue("");
  await expect(page.getByRole("link", { name: "שמירה במלאי" }).first()).toBeVisible();
  const heading = page.getByRole("heading", { name: /בלי חנות/, level: 2 });
  await expect(heading).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await shot(page, "shopping-one-off");

  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: bulbs })).toHaveCount(0);

  await page.goto("/inventory/shopping");
  // Tapping the name (not the box) ticks the row.
  await page.getByText(bulbs, { exact: true }).click();
  await expect(line(page, bulbs)).toBeChecked();
  await page.getByRole("button", { name: /סיימנו קניות · בלי חנות/ }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
  await expect(line(page, bulbs)).toHaveCount(0);
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: bulbs })).toHaveCount(0);
});

test("shopping: a pantry name bumps the pantry item, 'save to pantry' brings the name", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `ויקטורי ${id}`;
  const rice = `אורז ${id}`;
  const gift = `מתנה ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: rice, store, want: "0" });
    await page.goto("/inventory/shopping");
    const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
    await box.fill(rice);
    await box.press("Enter");
    await expect(page.getByTestId(`store-${store}`)).toContainText(rice);
    // The pantry item has no "save to pantry" link (other one-offs may be on the list at the same time).
    await expect(page.locator("li", { has: page.getByRole("checkbox", { name: rice }) }).getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);

    await box.fill("א".repeat(81));
    await box.press("Enter");
    await expect(page.locator(".field-error")).toContainText("צריך שם");

    await box.fill(gift);
    await box.press("Enter");
    await expect(line(page, gift)).toBeVisible();
    await page.locator("li", { has: page.getByRole("checkbox", { name: gift }) }).getByRole("link", { name: "שמירה במלאי" }).click();
    await expect(page.getByLabel("שם")).toHaveValue(gift);
  } finally {
    await cleanup(page, { items: [rice], store });
  }
});

test("shopping: undo within 10 seconds brings stock back and removes the expense", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `רמי ${id}`;
  const rice = `אורז ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: rice, store, want: "2" });

    await page.goto("/inventory/shopping");
    const section = page.getByTestId(`store-${store}`);
    await line(page, `${rice} ×2`).click();
    await expect(line(page, `${rice} ×2`)).toBeChecked();
    await section.getByRole("button", { name: /סיימנו קניות/ }).click();
    await expect(page.getByText("פריט אחד חוזר למלאי")).toBeVisible();
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("12");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(section).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();

    await page.getByRole("button", { name: "ביטול" }).click();
    await expect(line(page, `${rice} ×2`)).toBeChecked();

    await page.goto("/expenses");
    await expect(page.getByText(`${store} · קניות`)).toHaveCount(0);
    await page.goto("/inventory");
    await expect(chip(page, rice)).toHaveText("0 מתוך 2");
  } finally {
    await cleanup(page, { items: [rice], store });
  }
});

test("shopping: the toast goes away after 10 seconds and 'העתק' text groups by store", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `יוחננוף ${id}`;
  const tea = `תה ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: tea, store, want: "1" });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/inventory/shopping");
    await page.getByRole("button", { name: "העתקה כטקסט" }).click();
    await expect(page.getByText("הועתק")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`${store}\nאחר\n- ${tea} ×1`);

    await line(page, tea).click();
    await page.getByTestId(`store-${store}`).getByRole("button", { name: /סיימנו קניות/ }).click();
    await page.getByRole("button", { name: "שמירה" }).click();
    const toast = page.getByRole("status").filter({ hasText: "הקנייה נשמרה" });
    await expect(toast).toBeVisible();
    await expect(toast).toBeHidden({ timeout: 15_000 });
  } finally {
    await cleanup(page, { items: [tea], store });
  }
});
