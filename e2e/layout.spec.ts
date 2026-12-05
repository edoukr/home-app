import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";
import { checkLayout } from "./layout";

// Visits every page with seeded data (long Hebrew names included) and checks the layout.
// The server clock is pinned to Wednesday 2026-12-02 12:00 (see playwright.config.ts).

const LONG_PROJECT = "שיפוץ מקיף של חדר הרחצה הראשי כולל החלפת כל הצנרת הישנה";
const LONG_STORE = "מרכז הבית והגן של רשת החנויות הארצית לכלי עבודה";
const LONG_NOTE = "קניות גדולות לקראת החג עם כל המשפחה המורחבת ועוד כמה דברים שהיינו צריכים לקנות בדרך הביתה";
const LONG_ITEM = "שמן זית כתית מעולה מהדורה מיוחדת בבקבוק זכוכית כהה גדול במיוחד";

async function seed(page: Page, tag: string) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(`${LONG_STORE} ${tag}`);
  await page.getByRole("radio", { name: "חנות", exact: true }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("1234.5");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByLabel("הערה (לא חובה)").fill(LONG_NOTE);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(`${LONG_ITEM} ${tag}`);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("5");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`${LONG_PROJECT} ${tag}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  await page.getByRole("textbox").first().fill("להזמין שרברב שיבוא לבדוק את כל הצנרת בקיר המזרחי");
  await page.getByRole("button", { name: /הוספה|שמירה/ }).first().click();
  await expect(page.getByText("להזמין שרברב שיבוא")).toBeVisible();

  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill("סעודה משפחתית גדולה עם כל הדודים והדודות");
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
}

/** First link on `from` whose href starts with `prefix` and is a detail page. */
async function firstHref(page: Page, from: string, pattern: RegExp): Promise<string> {
  await page.goto(from);
  const hrefs = await page.locator("main a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  const found = hrefs.find((h) => pattern.test(h.split("?")[0]) && !STATIC_PAGES.includes(h.split("?")[0]));
  if (!found) throw new Error(`no link matching ${pattern} on ${from}`);
  return found;
}

const STATIC_PAGES = [
  "/",
  "/expenses",
  "/expenses/new",
  "/expenses/trends",
  "/expenses/budgets",
  "/expenses/inbox",
  "/inventory",
  "/inventory/new",
  "/inventory/shopping",
  "/meals",
  "/meals/new",
  "/projects",
  "/projects/new",
  "/chores",
  "/chores/all",
  "/chores/new",
  "/smart-home",
  "/feedback",
  "/settings",
  "/settings/audit",
  "/settings/gmail",
  "/settings/learned",
  "/settings/monitoring",
  "/settings/riseup",
  "/settings/shopping",
  "/settings/stores",
  "/settings/stores/new",
  "/settings/syncs",
  "/privacy",
  "/no-such-page",
];

for (const width of [360, 412]) {
  test(`layout is clean on every page at ${width}px`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: 800 });
    await signIn(page);
    await seed(page, `${width}-${Date.now() % 1000}`);

    const detail = [
      await firstHref(page, "/expenses", /^\/expenses\/[^/]+$/),
      await firstHref(page, "/inventory", /^\/inventory\/[^/]+$/),
      await firstHref(page, "/projects", /^\/projects\/[^/]+$/),
      await firstHref(page, "/meals", /^\/meals\/[^/]+$/),
      await firstHref(page, "/settings/stores", /^\/settings\/stores\/[^/]+$/),
      await firstHref(page, "/chores/all", /^\/chores\/[^/]+\/edit$/),
    ];
    const paths = [...STATIC_PAGES, ...detail, ...detail.filter((d) => /^\/meals\//.test(d)).map((d) => `${d}/edit`)];

    const failures: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      try {
        await checkLayout(page);
      } catch (e) {
        failures.push(`${path}: ${(e as Error).message}`);
      }
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
}
