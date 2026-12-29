import { expect, test, type Page } from "@playwright/test";
import { hydrateOnGoto, pickCategory, shot, signIn, fillNeed, stockChip, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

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
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await fillNeed(page, f.want);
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
  await list.getByLabel("איפה קונים", { exact: true }).selectOption({ label: store });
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
    await expect(page.getByTestId("delete-toast")).toBeVisible();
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

const chip = stockChip;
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
    await expect(section.getByRole("heading", { name: `פרויקט: ${project}`, level: 3 })).toBeVisible({ timeout: 15_000 });
    await expect(line(page, `${milk} ×3`)).toBeVisible();
    await expect(section).toContainText("3% · הוסיף: Test");
    await expect(section.getByRole("button", { name: /סיימנו קניות/ })).toHaveCount(0);

    // Tick two: struck through, and the ticked item sinks below the open one.
    await line(page, `${milk} ×3`).click();
    await expect(line(page, `${milk} ×3`)).toBeChecked();
    await expect(section.locator(".shop-item").nth(1)).toContainText(milk);
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/inventory/shopping"));
    await line(page, paint).click();
    await expect(line(page, paint)).toBeChecked();
    await saved;
    await expect(section.locator(".shop-item[data-checked='true'] .shop-name").first()).toHaveCSS("text-decoration-line", "line-through");

    // The tick is shared: it is still there after a reload.
    await page.reload();
    await expect(line(page, `${milk} ×3`)).toBeChecked();

    // The finish button is as wide as the list: the edges line up.
    const finishBox = await section.getByRole("button", { name: /סיימנו קניות/ }).boundingBox();
    const listBox = await section.locator(".shop-item").first().boundingBox();
    expect(Math.abs(finishBox!.width - listBox!.width)).toBeLessThanOrEqual(1);
    await section.getByRole("button", { name: /סיימנו קניות/ }).click();
    // Only the pantry item "returns to stock"; the project item says which project it is for (#324).
    await expect(page.getByText("פריט אחד חוזר למלאי")).toBeVisible();
    await expect(page.getByText(`פריט אחד לפרויקט ${project}`)).toBeVisible();
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("abc");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator(".field-error")).toContainText("הסכום");
    await expect(page.getByLabel("כמה שילמנו? (₪, לא חובה)")).toHaveValue("abc");
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("87.50");
    await page.getByRole("button", { name: "שמירה" }).click();

    await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
    await expect(section).toContainText(eggs);
    await expect(section).not.toContainText(milk);
    await expect(section).not.toContainText(paint);

    await page.goto("/expenses");
    const expense = page.getByRole("link", { name: /₪87\.50/ }).filter({ hasText: `${store}: ${milk}, ${paint}` });
    await expect(expense).toBeVisible();
    await shot(page, "expenses-shopping-trip");
    await expect(expense).toContainText("מכולת");

    await page.goto("/inventory");
    await expect(chip(page, milk)).toHaveText("3 יח׳");
    await expect(chip(page, eggs)).toHaveText("0 יח׳");
    await expect(chip(page, eggs)).toHaveClass(/inv-chip-low/);
  } finally {
    await cleanup(page, { items: [milk, eggs], project, store });
  }
});

test("shopping: finishing with only a project item logs one project expense for the paid sum", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `בריקו ${id}`;
  const project = `מרפסת ${id}`;
  const screws = `ברגים ${id}`;
  try {
    await addStore(page, store);
    await addProject(page, project, screws, store);
    await page.goto("/inventory/shopping");
    const section = page.getByTestId(`store-${store}`);
    await line(page, screws).click();
    await expect(line(page, screws)).toBeChecked();
    await section.getByRole("button", { name: /סיימנו קניות/ }).click();
    await page.getByLabel("כמה שילמנו? (₪, לא חובה)").fill("95");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();

    await page.goto("/expenses");
    const expense = page.getByRole("link", { name: /₪95/ }).filter({ hasText: `${store} · קניות: פרויקט ${project}` });
    await expect(expense).toHaveCount(1);
    await expect(page.getByRole("link", { name: /קניות: פריט אחד/ }).filter({ hasText: store })).toHaveCount(0);
    await shot(page, "project-shopping-expense");
  } finally {
    await cleanup(page, { items: [], project, store });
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
  // No "save to pantry" link on a line in the store.
  await expect(page.getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);
  // Without any store set up there is no "בלי חנות" heading, only the count.
  if ((await page.getByRole("heading", { level: 2 }).count()) === 0) {
    await expect(page.getByRole("heading", { name: /בלי חנות/ })).toHaveCount(0);
    await expect(page.getByTestId("shop-count")).toContainText(/פריט/);
  }
  await shot(page, "shopping-one-off");

  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: bulbs })).toHaveCount(0);

  await page.goto("/inventory/shopping");
  // Tapping the name (not the box) ticks the row.
  await page.getByText(bulbs, { exact: true }).click();
  await expect(line(page, bulbs)).toBeChecked();
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
  // Offered for the pantry; not taking it keeps the pantry clean.
  // The offer shows while the undo toast is open, and nothing is pre-ticked.
  await expect(page.getByRole("group", { name: "לשמור במלאי?" })).toContainText(bulbs);
  await expect(page.getByRole("checkbox", { name: bulbs })).not.toBeChecked();
  // Easy to hit at the till: big box, tall row, names not repeated in the title.
  const pick = page.getByRole("group", { name: "לשמור במלאי?" }).locator("label", { hasText: bulbs });
  expect((await pick.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await page.getByRole("checkbox", { name: bulbs }).boundingBox())!.width).toBeGreaterThanOrEqual(24);
  await expect(page.getByRole("group", { name: "לשמור במלאי?" }).locator("strong")).toHaveText("לשמור במלאי?");
  await page.getByRole("button", { name: "לא עכשיו" }).click();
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
    await expect(page.getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);
    await line(page, gift).click();
    await expect(line(page, gift)).toBeChecked();
    await page.getByTestId("shopping-list").getByRole("button", { name: /סיימנו קניות/ }).first().click();
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    // Save the bought one-off to the pantry in one tap.
    await page.getByRole("group", { name: "לשמור במלאי?" }).getByRole("checkbox", { name: gift }).check();
    await page.getByRole("button", { name: "שמירה במלאי", exact: true }).click();
    await expect(page.getByRole("group", { name: "לשמור במלאי?" })).toHaveCount(0);
    await page.goto("/inventory");
    await expect(page.getByRole("link", { name: gift, exact: true }).first()).toBeVisible();
  } finally {
    await cleanup(page, { items: [rice, gift], store });
  }
});

test("shopping: typing shows suggestions from the pantry, one tap adds", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `רמי ${id}`;
  const milk = `חלבון ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: milk, store, want: "0" });
    await page.goto("/inventory/shopping");
    const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
    await box.fill("חלבו");
    await shot(page, "shopping-suggestions");
    await page.getByRole("button", { name: `להוסיף לרשימה: ${milk}` }).click();
    await expect(page.getByTestId(`store-${store}`)).toContainText(milk);
    await expect(box).toHaveValue("");
    await box.fill("zzzzqq");
    await expect(page.getByRole("group", { name: "הצעות" })).toHaveCount(0);
  } finally {
    await cleanup(page, { items: [milk], store });
  }
});

test("shopping: when copying fails the list text is shown selected", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const store = `קרפור ${id}`;
  const tea = `תה ${id}`;
  try {
    await addStore(page, store);
    await addItem(page, { name: tea, store, want: "1" });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) }, configurable: true });
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    });
    await page.goto("/inventory/shopping");
    await page.getByRole("button", { name: "העתקה כטקסט" }).click();
    await expect(page.getByText("ההעתקה לא הצליחה")).toBeVisible();
    const box = page.getByRole("textbox", { name: "הטקסט של הרשימה" });
    await expect(box).toBeVisible();
    await expect(box).toHaveValue(new RegExp(`- ${tea}$`, "m"));
    await expect(box).toBeFocused();
    await shot(page, "copy-list-text");
  } finally {
    await cleanup(page, { items: [tea], store });
  }
});

test("shopping: undo brings stock back and removes the expense", async ({ page }) => {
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
    await expect(chip(page, rice)).toHaveText("0 יח׳");
  } finally {
    await cleanup(page, { items: [rice], store });
  }
});

test("shopping: the undo toast stays until closed and 'העתק' text groups by store", async ({ page }) => {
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
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`${store}\nאחר\n- ${tea}`);
    await line(page, tea).click();
    await page.getByTestId(`store-${store}`).getByRole("button", { name: /סיימנו קניות/ }).click();
    await page.getByRole("button", { name: "שמירה" }).click();
    const toast = page.getByRole("status").filter({ hasText: "הקנייה נשמרה" });
    await expect(toast).toBeVisible();
    // An undo toast stays until the user acts on it or closes it.
    await page.waitForTimeout(11_000);
    await expect(toast).toBeVisible();
    await toast.getByRole("button", { name: "סגירה" }).click();
    await expect(toast).toBeHidden();
  } finally {
    await cleanup(page, { items: [tea], store });
  }
});

test("shopping: opening finish on a stale page re-reads the list", async ({ page, context }) => {
  await signIn(page);
  const name = `סבון ${Date.now()}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(name);
  await box.press("Enter");
  await expect(line(page, name)).toBeVisible();
  await page.getByText(name, { exact: true }).click();
  await expect(line(page, name)).toBeChecked();

  // The other phone, same list, finishes first.
  const other = await context.newPage();
  await other.goto("/inventory/shopping");
  await other.getByRole("button", { name: /סיימנו קניות/ }).click();
  await other.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(other.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();

  // This page is stale: it still shows the ticked line.
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  // Opening the sheet re-reads the list, so the finished line goes away and no wrong count is shown.
  await expect(line(page, name)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /סיימנו קניות/ })).toHaveCount(0);
});

test("shopping: ticking for the next store closes the last trip's undo toast (#1038)", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const storeA = `שופרסל ${id}`;
  const storeB = `סופר-פארם ${id}`;
  const a = `חלב ${id}`;
  const b = `סבון ${id}`;
  try {
    await addStore(page, storeA);
    await addStore(page, storeB);
    await addItem(page, { name: a, store: storeA, want: "1" });
    await addItem(page, { name: b, store: storeB, want: "1" });
    await page.goto("/inventory/shopping");
    await line(page, a).click();
    await page.getByTestId(`store-${storeA}`).getByRole("button", { name: /סיימנו קניות/ }).click();
    await page.getByRole("button", { name: "שמירה" }).click();
    const toast = page.getByRole("status").filter({ hasText: "הקנייה נשמרה" });
    await expect(toast).toBeVisible();
    await line(page, b).click();
    await expect(toast).toBeHidden();
    await page.getByTestId(`store-${storeB}`).getByRole("button", { name: /סיימנו קניות/ }).click();
    await expect(page.getByRole("button", { name: "שמירה" })).toBeVisible();
    await shot(page, "shopping-two-stores");
  } finally {
    await cleanup(page, { items: [a, b], store: storeA });
    await cleanup(page, { items: [], store: storeB });
  }
});

test("shopping: the finish sheet starts with the priced project items' sum (#1498)", async ({ page }) => {
  await signIn(page);
  const project = `ארון ${uid()}`;
  const screws = `ברגים ${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(project);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill(screws);
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("30");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText(screws)).toBeVisible();

  await page.goto("/inventory/shopping");
  await page.getByRole("checkbox", { name: new RegExp(screws) }).click();
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  await expect(page.getByLabel("כמה שילמנו? (₪, לא חובה)")).toHaveValue("30");
  await shot(page, "shopping-finish-prefilled");
});
