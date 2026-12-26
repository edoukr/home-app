import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { pickCategory, shot, signIn, fillNeed, setCount } from "./helpers";

/** Open a collapsible group by its title, unless it is already open (a lone group opens by itself). */
async function openGroup(page: Page, title: RegExp) {
  const group = page.locator("details", { has: page.locator("summary", { hasText: title }) });
  if (!(await group.evaluate((el: HTMLDetailsElement) => el.open))) await group.locator("summary").click();
}

test("settings: days ahead moves an item on and off the shopping list, item history", async ({ page }) => {
  await signIn(page);
  const name = `אורז ${Date.now()}`;

  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("30");
  await fillNeed(page, "1");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  // Three uses in one day: about 3 a day, so 27 left lasts about 9 days.
  for (const n of ["29", "28", "27"]) await setCount(page, name, n);

  try {
    // Home links to the settings page.
    await page.goto("/");
    await page.getByRole("link", { name: "ניהול" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "ניהול", level: 1 })).toBeVisible();

    // The first screen links to each part; the home settings are rows, not fields.
    await expect(page.getByRole("link", { name: /^תקציב חודשי/ })).toHaveAttribute("href", "/expenses/budgets?from=%2Fsettings");
    await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toHaveCount(0);

    // The pantry row is only a count; the known/learning split is on its own page.
    await expect(page.getByRole("link", { name: /^פריטים במלאי/ })).toContainText(/\d+ פריטים|פריט אחד/);
    await shot(page, "manage-items-count");

    // The learned items are on their own page. Every collapsible line shows a chevron.
    await page.getByRole("link", { name: /^פריטים במלאי/ }).click();
    await expect(page).toHaveURL(/\/settings\/learned$/);
    // The marker is a border chevron, not the mirrored "‹" glyph: closed points left (inline-end), open points down.
    const marker = await page.locator("summary").first().evaluate((el) => {
      const s = getComputedStyle(el, "::after");
      const m = new DOMMatrix(s.transform);
      // The chevron's tip is the box's bottom-left corner (borders: left + bottom). Rotate that
      // corner direction (-1, 1) by the transform to see where the tip really points on screen.
      const tipX = Math.sign(Math.round(m.a * -1 + m.c * 1));
      const tipY = Math.sign(Math.round(m.b * -1 + m.d * 1));
      return {
        content: s.content,
        left: s.borderLeftWidth,
        bottom: s.borderBottomWidth,
        top: s.borderTopWidth,
        right: s.borderRightWidth,
        tipX,
        tipY,
        open: (el.parentElement as HTMLDetailsElement).open,
      };
    });
    expect(marker.content).not.toContain("‹");
    expect([marker.left, marker.bottom, marker.top, marker.right]).toEqual(["2px", "2px", "0px", "0px"]);
    // Closed: tip points left (screen x < 0, no vertical). Open: tip points down (screen y > 0, no horizontal).
    if (marker.open) expect([marker.tipX, marker.tipY]).toEqual([0, 1]);
    else expect([marker.tipX, marker.tipY]).toEqual([-1, 0]);
    // The known group is open at once, no tap needed.
    await expect(page.getByTestId("learned").getByRole("link", { name })).toBeVisible();
    await shot(page, "learned-open");
    const row = page.getByTestId("learned").getByRole("link", { name });
    await expect(row).toContainText("בשבוע");
    await expect(row).toContainText("ייגמר בעוד כ־9 ימים");
    await expect(row).toContainText("שימוש אחרון: היום");
    await expect(row).toContainText("3 שימושים");

    // Bad value shows an error.
    await page.goto("/settings");
    await page.getByRole("link", { name: /^רשימת קניות/ }).click();
    await expect(page).toHaveURL(/\/settings\/shopping$/);
    await expect(page.getByLabel("כמה ימים אחורה")).toBeHidden();
    await page.getByLabel("ייגמר בתוך כמה ימים").fill("20");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator(".field-error")).toContainText("בין 1 ל-14");
    // Focus moves to the field with the error, and what was typed stays.
    await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toBeFocused();
    await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toHaveValue("20");

    // 10 days ahead: 9 days left is now a suggestion ("אולי נגמר?").
    await page.getByLabel("ייגמר בתוך כמה ימים").fill("10");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("status")).toHaveText("נשמר");
    await page.goto("/inventory");
    await expect(page.getByTestId("maybe-list")).toContainText(name);

    // Back to the default: the suggestion goes away.
    await page.goto("/settings/shopping");
    // "מתקדם" stays open after a save.
    await page.getByText("מתקדם", { exact: true }).click();
    await page.getByLabel("כמה ימים אחורה").fill("30");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("status")).toHaveText("נשמר");
    await expect(page.getByLabel("כמה ימים אחורה")).toBeVisible();

    // Reset asks first; "no" keeps the numbers.
    await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
    // The question is set apart from "שמירה" (#1370).
    const saveBox = await page.getByRole("button", { name: "שמירה", exact: true }).boundingBox();
    const askBox = await page.getByRole("alertdialog", { name: "אישור איפוס" }).boundingBox();
    expect(askBox!.y - (saveBox!.y + saveBox!.height)).toBeGreaterThanOrEqual(20);
    await page.getByRole("button", { name: "לא, להשאיר" }).click();
    await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toHaveValue("10");
    await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
    await page.getByRole("button", { name: "כן, לאפס" }).click();
    await expect(page.getByRole("status")).toHaveText("חזר לברירות מחדל");
    await expect(page).toHaveURL(/\/settings\/shopping$/);
    await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toHaveValue("3");
    await shot(page, "settings-reset-done");
    await page.goto("/inventory");
    await expect(page.getByTestId("maybe-list")).toHaveCount(0);

    // History: newest first, 24h time.
    await page.goto("/settings/learned");
    await page.getByTestId("learned").getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    // Back: the known rows are still open.
    await page.goBack();
    await expect(page.getByTestId("learned").getByRole("link", { name })).toBeVisible();
    await page.getByTestId("learned").getByRole("link", { name }).click();
    const uses = page.getByTestId("history").getByRole("listitem");
    await expect(uses).toHaveCount(3);
    await expect(uses.first()).toHaveText(/^\d{2}\/\d{2}\/\d{4} · ([01]\d|2[0-3]):[0-5]\d$/);
    // Every learned row ends with "←"; the item page opens the item in the pantry.
    await page.goBack();
    await expect(page.getByTestId("learned").getByRole("link", { name })).toContainText("←");
    await page.getByTestId("learned").getByRole("link", { name }).click();
    await shot(page, "item-history-link");
    await page.getByRole("link", { name: /^לפריט במלאי/ }).click();
    await expect(page).toHaveURL(/\/inventory\/[^/?]+\?from=/);
    await expect(page.getByRole("heading", { name: "עריכת פריט", level: 1 })).toBeVisible();
    await expect(page.getByLabel("שם")).toHaveValue(name);
    // The back link names the item history it goes to, not the kitchen.
    await expect(page.getByRole("link", { name: "→ היסטוריית הפריט" })).toBeVisible();
  } finally {
    await page.goto("/settings/shopping");
    await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
    await page.getByRole("button", { name: "כן, לאפס" }).click();
    await expect(page).toHaveURL(/\/settings\/shopping$/);
    await page.goto("/inventory");
    await page.getByRole("link", { name, exact: true }).click();
    await page.getByRole("button", { name: "מחיקת פריט" }).click();
    await expect(page.getByTestId("delete-toast")).toBeVisible();
  }
});

test("settings: items without a rate say they are still learning", async ({ page }) => {
  await signIn(page);
  const name = `מלח ${Date.now()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("5");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  await page.goto("/settings/learned");
  await openGroup(page, /^עוד לומדים \(\d+\)$/);
  await expect(page.getByTestId("learning").getByRole("link", { name })).toContainText("עוד לא היה שימוש");

  await page.goto("/inventory");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});
