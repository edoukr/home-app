import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function addStore(page: Page, name: string, projectDefault = false) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  if (projectDefault) await page.getByRole("checkbox", { name: "ברירת מחדל לקניות של פרויקטים" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function deleteStore(page: Page, name: string) {
  await page.goto("/settings/stores");
  const link = page.getByRole("link", { name }).first();
  if ((await link.count()) === 0) return;
  await link.click();
  await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

async function deleteProject(page: Page, name: string) {
  await page.goto("/projects");
  const p = page.getByRole("link", { name }).first();
  if ((await p.count()) === 0) return;
  await p.click();
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
}

async function newProject(page: Page, name: string) {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

test("edit a task and a to-buy line in place; the store stays for the next item", async ({ page }) => {
  await signIn(page);
  // Short names: long numbers in the title or the store name would scroll the page sideways on their own.
  const id = Date.now() % 100000;
  const a = `ACE ${id}`;
  const b = `הום ${id}`;
  const project = `עריכה ${id}`;
  try {
    await addStore(page, a);
    await addStore(page, b, true);
    await newProject(page, project);

    const tasks = page.getByTestId("list-task");
    for (const t of ["לקדוח", "לצבוע"]) {
      await tasks.getByLabel("משימה חדשה").fill(t);
      await tasks.getByRole("button", { name: "הוספה" }).click();
      await expect(tasks.getByText(t, { exact: true })).toBeVisible();
    }
    // Tap the text: fields with שמירה / ביטול. ביטול changes nothing.
    await tasks.getByRole("button", { name: "עריכה: לקדוח" }).click();
    await tasks.getByLabel("המשימה").fill("משהו אחר");
    await tasks.getByRole("button", { name: "ביטול" }).click();
    await expect(tasks.getByText("לקדוח", { exact: true })).toBeVisible();
    // A task is ticked, then edited: it keeps its tick and its place.
    await tasks.getByRole("checkbox", { name: "לקדוח" }).click();
    await expect(tasks.getByRole("checkbox", { name: "לקדוח" })).toBeChecked();
    await tasks.getByRole("button", { name: "עריכה: לקדוח" }).click();
    await tasks.getByLabel("המשימה").fill("לקדוח חורים");
    await tasks.getByRole("button", { name: "שמירה" }).click();
    await expect(tasks.getByRole("checkbox", { name: "לקדוח חורים" })).toBeChecked();
    await expect(tasks.getByRole("checkbox")).toHaveCount(2);
    await expect(tasks.getByRole("checkbox").first()).toHaveAccessibleName("לקדוח חורים");
    // A wrong edit shows the error and keeps what was typed.
    await tasks.getByRole("button", { name: "עריכה: לצבוע" }).click();
    await tasks.getByLabel("המשימה").fill(" ");
    await tasks.getByRole("button", { name: "שמירה" }).click();
    await expect(tasks.getByLabel("המשימה")).toHaveValue(" ");
    await tasks.getByLabel("המשימה").fill("לצבוע קיר");
    await tasks.getByRole("button", { name: "שמירה" }).click();
    await expect(tasks.getByText("לצבוע קיר", { exact: true })).toBeVisible();

    // To buy: the store picked for the first item is still picked for the second.
    const buy = page.getByTestId("list-buy");
    await expect(buy.getByLabel("איפה קונים (לא חובה)")).toContainText(`${b} (רגיל)`);
    // The usual store is the empty option only: it is not listed a second time.
    await expect(buy.getByLabel("איפה קונים (לא חובה)").locator("option", { hasText: b })).toHaveCount(1);
    await buy.getByLabel("איפה קונים (לא חובה)").selectOption({ label: a });
    await buy.getByLabel("פריט לקנייה").fill("ברגים 4 מ״מ");
    await buy.getByLabel("מחיר (₪, לא חובה)").fill("180");
    await buy.getByRole("button", { name: "הוספה" }).click();
    await expect(buy.getByText("ברגים 4 מ״מ · ₪180")).toBeVisible();
    await expect(buy.getByLabel("איפה קונים (לא חובה)").first()).toHaveValue(/.+/);
    await expect(buy.getByLabel("איפה קונים (לא חובה)").first().locator("option:checked")).toHaveText(a);
    await buy.getByLabel("פריט לקנייה").fill("דיבלים");
    await buy.getByRole("button", { name: "הוספה" }).click();
    await expect(buy.getByText("דיבלים")).toBeVisible();
    await expect(buy.locator(".todo-store")).toHaveText([a, a]);

    // Change the text, the price and the store: tap, type, שמירה.
    await buy.getByRole("button", { name: "עריכה: ברגים 4 מ״מ · ₪180" }).click();
    const editing = buy.locator("li[data-editing]");
    await editing.getByLabel("פריט לקנייה").fill("ברגים 5 מ״מ");
    await editing.getByLabel("מחיר (₪, לא חובה)").fill("210");
    await editing.locator("select").selectOption({ label: `${b} (רגיל)` });
    await shot(page, "project-edit-buy-line");
    await editing.getByRole("button", { name: "שמירה" }).click();
    await expect(buy.getByText("ברגים 5 מ״מ · ₪210")).toBeVisible();
    await expect(page.getByTestId("budget-text")).toContainText("עוד ₪210 לקנות");
    await expect(buy.locator("li", { hasText: "ברגים 5 מ״מ" }).locator(".todo-store")).toHaveText(b);
    // Same place: still first.
    await expect(buy.getByRole("checkbox").first()).toHaveAccessibleName("ברגים 5 מ״מ · ₪210");
  } finally {
    await deleteProject(page, project);
    await deleteStore(page, a);
    await deleteStore(page, b);
  }
});

test("the three add rows end with הוספה at the inline-end, at 320px too", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn(page);
  // Short names: a long number in the title would scroll the page sideways on its own.
  const id = Date.now() % 100000;
  const store = `חנות ${id}`;
  const project = `שורות ${id}`;
  try {
    await addStore(page, store, true);
    await newProject(page, project);
    for (const [testId, textLabel] of [
      ["list-task", "משימה חדשה"],
      ["list-buy", "פריט לקנייה"],
      ["costs", "תיאור העלות"],
    ] as const) {
      const section = page.getByTestId(testId);
      const text = await section.getByLabel(textLabel).boundingBox();
      const button = await section.getByRole("button", { name: "הוספה" }).boundingBox();
      const form = await section.locator("form.proj-add").first().boundingBox();
      if (!text || !button || !form) throw new Error(`no boxes in ${testId}`);
      // RTL: the inline-end is the left edge. The button touches it.
      expect(Math.abs(button.x - form.x), `${testId}: button ${button.x}/${button.width} form ${form.x}/${form.width}`).toBeLessThan(2);
      // The description is never squeezed: it has a line of its own on a narrow phone, or most of one.
      if (testId !== "list-task") expect(text.width).toBeGreaterThan(200);
    }
    // The cost row: description line, then [₪][הוספה].
    const costs = page.getByTestId("costs");
    const desc = await costs.getByLabel("תיאור העלות").boundingBox();
    const price = await costs.getByLabel("סכום (₪)").boundingBox();
    expect(price && desc && price.y > desc.y + desc.height - 1).toBe(true);
    await expect(costs.getByLabel("תיאור העלות")).toHaveAttribute("placeholder", "על מה שילמנו?");
    await shot(page, "project-add-rows");
  } finally {
    await deleteProject(page, project);
    await deleteStore(page, store);
  }
});

test("a failed tick says so", async ({ page }) => {
  await signIn(page);
  await newProject(page, `טיק ${Date.now()}`);
  const tasks = page.getByTestId("list-task");
  await tasks.getByLabel("משימה חדשה").fill("לשטוף");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText("לשטוף", { exact: true })).toBeVisible();

  let fail = true;
  // Server actions are POSTs with a `next-action` header: cut them off like a lost connection.
  await page.route("**/*", (route) => {
    if (fail && route.request().method() === "POST" && "next-action" in route.request().headers()) return route.abort();
    return route.continue();
  });
  await tasks.getByRole("checkbox", { name: "לשטוף" }).click();
  await expect(page.getByTestId("error-toast")).toContainText("לא הצלחנו לשמור את הסימון");
  await expect(tasks.getByRole("checkbox", { name: "לשטוף" })).not.toBeChecked();
  // The next try works.
  fail = false;
  await tasks.getByRole("checkbox", { name: "לשטוף" }).click();
  await expect(tasks.getByRole("checkbox", { name: "לשטוף" })).toBeChecked();
});

test("a new task and a delete show at once; a failed delete brings the row back and says so", async ({ page }) => {
  await signIn(page);
  await newProject(page, `מיידי ${Date.now()}`);
  const tasks = page.getByTestId("list-task");

  let fail = false;
  // Server actions are slow, so anything that shows before they answer is optimistic.
  await page.route("**/*", async (route) => {
    const action = route.request().method() === "POST" && "next-action" in route.request().headers();
    if (action && fail) return route.abort();
    if (action) await new Promise((r) => setTimeout(r, 1500));
    return route.continue();
  });

  await tasks.getByLabel("משימה חדשה").fill("לצבוע");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText("לצבוע", { exact: true })).toBeVisible({ timeout: 1000 });
  // Saved a moment later: the row is real and can be ticked.
  await expect(tasks.getByRole("checkbox", { name: "לצבוע" })).toBeEnabled();

  fail = true;
  await tasks.getByRole("button", { name: "מחיקה: לצבוע" }).click();
  await expect(page.getByTestId("error-toast")).toContainText("לא נשמר, נסו שוב");
  await expect(tasks.getByText("לצבוע", { exact: true })).toBeVisible();

  fail = false;
  await tasks.getByRole("button", { name: "מחיקה: לצבוע" }).click();
  await expect(tasks.getByText("לצבוע", { exact: true })).toBeHidden({ timeout: 1000 });
  await expect(page.getByTestId("undo-toast")).toBeVisible();
});

test("a long task name is clamped in the delete toast; ביטול stays on screen", async ({ page }) => {
  await signIn(page);
  await newProject(page, "ארוך " + Date.now());
  const tasks = page.getByTestId("list-task");
  const long = "https://example.com/" + "a".repeat(200);
  await tasks.getByLabel("משימה חדשה").fill(long);
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await tasks.getByRole("button", { name: /^מחיקה: https:\/\/example\.com\/a+/ }).click();
  const toast = page.getByTestId("undo-toast");
  await expect(toast).toBeVisible();
  const undo = toast.getByRole("button", { name: "ביטול" });
  await expect(undo).toBeVisible();
  const vw = page.viewportSize()!.width;
  const box = (await undo.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);
  expect((await toast.boundingBox())!.height).toBeLessThan(120);
  await undo.click();
  await expect(tasks.getByRole("checkbox", { name: /^https:\/\/example\.com\/a+/ })).toBeVisible();
});
