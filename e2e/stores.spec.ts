import { expect, test, type Page } from "@playwright/test";
import { pickCategory, shot, signIn } from "./helpers";

async function addStore(page: Page, f: { name: string; kind?: string; website?: string; categories?: string[]; projectDefault?: boolean }) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(f.name);
  if (f.kind) await page.getByRole("radio", { name: f.kind }).check();
  if (f.website) await page.getByLabel("אתר", { exact: true }).fill(f.website);
  for (const c of f.categories ?? []) await page.getByRole("checkbox", { name: c }).check();
  if (f.projectDefault) await page.getByRole("checkbox", { name: "ברירת מחדל לקניות של פרויקטים" }).check();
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
  await expect(page.getByRole("link", { name })).toHaveCount(0);
}

const row = (page: Page, name: string) => page.getByRole("link", { name }).first();

test("stores: add, validate, a category belongs to one store, edit", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const a = `אונליין ${id}`;
  const b = `מכולת ${id}`;
  try {
    await page.goto("/settings");
    await page.getByRole("link", { name: "מקומות קנייה" }).click();
    await expect(page).toHaveURL(/\/settings\/stores(\?.*)?$/);
    await expect(page.locator(".room-header p")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "+ מקום קנייה" })).toHaveCount(1);
    await expect(page.locator("main > .button")).toHaveCount(0);
    await shot(page, "stores-bottom-action");

    await addStore(page, { name: a, kind: "אונליין", website: "example.com", categories: ["אלכוהול"] });
    await expect(row(page, a)).toContainText("אונליין");
    await expect(row(page, a)).toContainText("אלכוהול");

    // Same name again is refused, a bad website too.
    await page.goto("/settings/stores/new");
    await page.getByLabel("שם", { exact: true }).fill(a);
    await page.getByRole("radio", { name: "חנות" }).check();
    await page.getByLabel("אתר", { exact: true }).fill("nope");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator(".field-error").first()).toBeVisible();
    await expect(page.getByText("כבר יש מקום קנייה בשם הזה")).toBeVisible();
    await expect(page.getByText("כתובת האתר לא תקינה")).toBeVisible();
    // The error is in view and the first bad field has focus, though save was tapped at the bottom.
    const nameField = page.locator('input[name="name"]');
    await expect(nameField).toBeFocused();
    await expect(nameField).toBeInViewport();

    // A bad website alone, with the save button far below it.
    await nameField.fill(`${a} חדש`);
    await page.getByRole("button", { name: "שמירה" }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator('input[name="website"]')).toBeFocused();
    await expect(page.getByText("כתובת האתר לא תקינה")).toBeInViewport();

    await addStore(page, { name: b, kind: "חנות", categories: ["קפה ותה"], projectDefault: true });
    await expect(row(page, b)).toContainText("ברירת מחדל לפרויקטים");

    // Taking a category moves it from the other store.
    await row(page, b).click();
    await page.getByRole("checkbox", { name: "אלכוהול" }).check();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/settings\/stores$/);
    await expect(row(page, b)).toContainText("אלכוהול");
    await expect(row(page, a)).toContainText("אין קטגוריות");

    // List rows: name, a muted line, "←"; the default kind "חנות" is not repeated.
    await expect(row(page, b)).toContainText("←");
    await expect(row(page, b)).not.toContainText("חנות");
    await expect(row(page, b)).toContainText("ברירת מחדל לפרויקטים");

    // The chip shows who owns the category now, and who loses it once ticked, before saving.
    await row(page, a).click();
    await expect(page.getByTestId("owner-אלכוהול")).toHaveText(`עכשיו: ${b}`);
    await expect(page.getByTestId("owner-project")).toHaveText(`עכשיו: ${b}`);
    await page.getByRole("checkbox", { name: /אלכוהול/ }).check();
    await page.getByRole("checkbox", { name: /ברירת מחדל לקניות של פרויקטים/ }).check();
    await expect(page.getByTestId("owner-אלכוהול")).toHaveText(`יעבור לכאן מ${b}`);
    await expect(page.getByTestId("owner-project")).toHaveText(`יעבור לכאן מ${b}`);
    await shot(page, "store-chip-owner");
  } finally {
    await deleteStore(page, a);
    await deleteStore(page, b);
  }
});

test("stores: item gets the category default, can override it, falls back when the store is deleted", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const a = `ספק ${id}`;
  const b = `חנות יין ${id}`;
  const item = `יין ${id}`;
  const project = `בית ${id}`;
  try {
    await addStore(page, { name: a, kind: "אונליין" });
    await addStore(page, { name: b, kind: "חנות", categories: ["אלכוהול"], projectDefault: true });

    // New item: the category default shows while no store is picked.
    await page.goto("/inventory/new");
    await page.getByLabel("שם").fill(item);
    await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
    // The name already guessed the category; pick it anyway.
    await pickCategory(page, "אלכוהול");
    await page.getByText("עוד פרטים").click();
    await expect(page.getByText(`ברירת מחדל לפי קטגוריה: ${b}`)).toBeVisible();
    await page.getByLabel("יש עכשיו", { exact: true }).fill("0");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/inventory\/new\?added=/);

    // It is out, so the shopping list shows the default store.
    await page.goto("/inventory/shopping");
    await expect(page.getByTestId(`store-${b}`)).toContainText(item);

    // The store opens with a flat sage band holding only its name (no bare count).
    const band = page.getByTestId(`store-${b}`).getByRole("heading", { level: 2 });
    await expect(band).toHaveText(b);
    await expect(band).toHaveCSS("background-color", "rgb(61, 214, 140)");
    await expect(band).toHaveCSS("background-image", "none");
    await shot(page, "shopping-store-band");

    // Override with the other store.
    await page.goto("/inventory");
    await page.getByRole("link", { name: item, exact: true }).first().click();
    await page.getByRole("group", { name: "איפה קונים (לא חובה)" }).getByRole("radio", { name: a }).check();
    await expect(page.getByText("ברירת מחדל לפי קטגוריה")).toHaveCount(0);
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    await page.goto("/inventory/shopping");
    await expect(page.getByTestId(`store-${a}`)).toContainText(item);

    // Delete the store it was set to: back to the category default.
    await deleteStore(page, a);
    await page.goto("/inventory/shopping");
    await expect(page.getByTestId(`store-${b}`)).toContainText(item);
    await page.goto("/inventory");
    await page.getByRole("link", { name: item, exact: true }).first().click();
    await expect(page.getByRole("radio", { name: "לפי קטגוריה" })).toBeChecked();
    await expect(page.getByText(`ברירת מחדל לפי קטגוריה: ${b}`)).toBeVisible();

    // Project to-buy items use the project-default store.
    await page.goto("/projects/new");
    await page.getByLabel("שם הפרויקט").fill(project);
    await page.getByRole("radio", { name: "בעבודה" }).check();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    const buy = page.getByTestId("list-buy");
    await expect(buy.getByLabel("איפה קונים", { exact: true })).toContainText(`${b} (רגיל)`);
    await buy.getByLabel("פריט לקנייה").fill("ברגים");
    await buy.getByRole("button", { name: "הוספה" }).click();
    await expect(buy.getByText("ברגים")).toBeVisible();
    await expect(buy.locator(".todo-store")).toHaveText(b);
  } finally {
    await page.goto("/projects");
    const p = page.getByRole("link", { name: project }).first();
    if ((await p.count()) > 0) {
      await p.click();
      await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
      await page.getByRole("button", { name: "כן, למחוק" }).click();
    }
    await page.goto("/inventory");
    const i = page.getByRole("link", { name: item, exact: true }).first();
    if ((await i.count()) > 0) {
      await i.click();
      await page.getByRole("button", { name: "מחיקת פריט" }).click();
      await expect(page.getByTestId("delete-toast")).toBeVisible();
    }
    await deleteStore(page, a);
    await deleteStore(page, b);
  }
});

test("stores: extra spaces in a name count as the same name", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const name = `שופרסל ${id} דיל`;
  try {
    await addStore(page, { name, kind: "חנות" });
    await page.goto("/settings/stores/new");
    await page.getByLabel("שם", { exact: true }).fill(`  שופרסל  ${id}   דיל `);
    await page.getByRole("radio", { name: "חנות" }).check();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("כבר יש מקום קנייה בשם הזה")).toBeVisible();
  } finally {
    await deleteStore(page, name);
  }
});

test("stores: an old form cannot undo someone else's change", async ({ page, context }) => {
  await signIn(page);
  const name = `ישן ${Date.now()}`;
  // A second tab stands in for the other phone.
  const other = await context.newPage();
  try {
    await addStore(page, { name, kind: "חנות" });
    await row(page, name).click();
    await expect(page).toHaveURL(/\/settings\/stores\/[^/]+/);
    await expect(page.getByLabel("שם", { exact: true })).toHaveValue(name);
    const url = page.url();

    // Someone else renames it while this form is open.
    await other.goto(url);
    await other.getByLabel("שם", { exact: true }).fill(`${name} חדש`);
    await other.getByRole("button", { name: "שמירה" }).click();
    await expect(other).toHaveURL(/\/settings\/stores$/);

    await page.getByRole("checkbox", { name: "קפה ותה" }).check();
    await page.getByRole("button", { name: "שמירה" }).click();
    const conflict = page.getByRole("alert").filter({ hasText: "מישהו שינה את זה בינתיים" });
    await expect(conflict).toBeVisible();
    await expect(conflict).toBeInViewport();
    await expect(conflict).toBeFocused();
    await expect(page).toHaveURL(url);

    await page.getByRole("button", { name: "טעינה מחדש" }).click();
    await expect(page.getByLabel("שם", { exact: true })).toHaveValue(`${name} חדש`);
  } finally {
    await other.close();
    await deleteStore(page, `${name} חדש`);
    await deleteStore(page, name);
  }
});

test("stores: saving a store the other person deleted says so and keeps the form", async ({ page, context }) => {
  await signIn(page);
  const name = `נמחק ${Date.now()}`;
  const other = await context.newPage();
  try {
    await addStore(page, { name, kind: "חנות" });
    await row(page, name).click();
    await expect(page).toHaveURL(/\/settings\/stores\/[^/]+/);
    await expect(page.getByLabel("שם", { exact: true })).toHaveValue(name);
    const url = page.url();

    await other.goto(url);
    await other.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
    await other.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(other).toHaveURL(/\/settings\/stores$/);

    await page.getByLabel("הערה", { exact: true }).fill("הערה שלא תאבד");
    await page.getByRole("button", { name: "שמירה" }).click();
    const gone = page.getByRole("alert").filter({ hasText: "מקום הקנייה הזה נמחק בינתיים" });
    await expect(gone).toBeVisible();
    await expect(page).toHaveURL(url);
    await expect(page.getByLabel("הערה")).toHaveValue("הערה שלא תאבד");
    await gone.getByRole("link", { name: "חזרה לרשימה" }).click();
    await expect(page).toHaveURL(/\/settings\/stores$/);
  } finally {
    await other.close();
    await deleteStore(page, name);
  }
});

test("stores: edit sender emails", async ({ page }) => {
  await signIn(page);
  const name = `שולחים ${Date.now()}`;
  try {
    await addStore(page, { name, kind: "אונליין" });
    await row(page, name).click();
    const senders = page.getByLabel("שולחי חשבוניות במייל");
    await senders.fill("nope");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("כתובת שולח לא תקינה")).toBeVisible();

    await senders.fill("Orders@Shop.com, @shop.co.il");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/settings\/stores$/);

    await row(page, name).click();
    await expect(senders).toHaveValue("orders@shop.com\n@shop.co.il");
  } finally {
    await deleteStore(page, name);
  }
});

test("stores: a failed save keeps the ticked categories", async ({ page }) => {
  await signIn(page);
  const name = `קפואים ${Date.now()}`;
  try {
    await page.goto("/settings/stores/new");
    await page.getByLabel("שם", { exact: true }).fill(name);
    await page.getByRole("radio", { name: "אונליין" }).check();
    const chip = page.getByRole("checkbox", { name: "קפואים" });
    await chip.check();
    const senders = page.getByLabel("שולחי חשבוניות במייל");
    await senders.fill("nope");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("כתובת שולח לא תקינה")).toBeVisible();
    await expect(chip).toBeChecked();

    await senders.fill("a@shop.com");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/settings\/stores$/);
    await expect(row(page, name)).toContainText("קפואים");
  } finally {
    await deleteStore(page, name);
  }
});

test("stores: an empty name shows the Hebrew error, not the browser bubble", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/stores/new");
  await expect(page.locator("form.expense-form")).toHaveAttribute("novalidate", "");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("צריך שם (עד 60 תווים)")).toBeVisible();
  await expect(page.locator('input[name="name"]')).toBeFocused();
  await expect(page).toHaveURL(/\/settings\/stores\/new/);
});
