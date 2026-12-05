import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("add, edit and delete an expense: three events and the full list", async ({ page }, testInfo) => {
  await signIn(page);
  const note = `חשמל-${testInfo.retry}-${Date.now() % 100000}`;

  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("240");
  await page.getByRole("radio", { name: "חשבונות" }).check();
  await page.getByLabel("הערה (לא חובה)").fill(note);
  await page.getByLabel("תאריך", { exact: true }).fill("2019-04-02");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // The full list has it, however old, and opens it. Save returns to the list.
  await page.goto("/settings");
  await page.getByRole("link", { name: "פעולות" }).click();
  await page.getByRole("link", { name: "כל ההוצאות" }).click();
  // Wait for the new tab's own form: text typed (or a submit) on the old tab is lost when it swaps in.
  await expect(page.getByTestId("all-filters")).toBeVisible();
  await page.getByLabel("חיפוש").fill(note);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/tab=all.*q=/);
  await expect(page.getByTestId("all-row")).toHaveCount(1);
  await expect(page.getByTestId("all-row")).toContainText("02/04/2019");
  await expect(page.getByTestId("all-total")).toContainText("₪240");
  await page.getByTestId("all-row").click();
  await page.getByLabel("סכום (₪)").fill("204");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/audit\?tab=all/);
  await expect(page.getByTestId("all-total")).toContainText("₪204");

  // Delete from the list, too.
  await page.getByTestId("all-row").click();
  await page.getByRole("button", { name: "מחיקת הוצאה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/audit\?tab=all/);
  await expect(page.getByTestId("all-row")).toHaveCount(0);

  await page.getByRole("link", { name: "היסטוריה" }).click();
  // Wait for the history tab first: text typed on the old tab is lost when the new one swaps in.
  await expect(page.getByTestId("history-filters")).toBeVisible();
  await page.getByLabel("חלק באפליקציה").selectOption({ label: "הוצאות" });
  await page.getByLabel("חיפוש").fill(note);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/tab=history.*q=/);
  const rows = page.getByTestId("audit-row");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "היום" })).toBeVisible();
  await expect(rows.nth(0)).toContainText("מחק");
  await expect(rows.nth(1)).toContainText("סכום: ₪240 ← ₪204");
  await expect(rows.nth(2)).toContainText("הוסיף");
  await expect(rows.nth(2)).toContainText("Test");
  await shot(page, "audit-history");
});

test("a history search with no results says nothing was found and offers to clear it", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/audit?tab=history&q=zzzנאנא");
  const empty = page.getByTestId("history-empty");
  await expect(empty).toContainText("לא נמצאו פעולות ל״zzzנאנא״");
  await expect(empty).not.toContainText("יירשמו כאן");
  await empty.getByRole("link", { name: "ניקוי סינון" }).click();
  await expect(page).toHaveURL(/tab=history$/);
  await expect(page.getByLabel("חיפוש")).toHaveValue("");
});

test("the audit view is only in ניהול, not on the expenses screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await expect(page.getByRole("link", { name: "פעולות" })).toHaveCount(0);
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: "פעולות" })).toHaveCount(0);
});

test("inventory: add, tap quantity (batched), delete: events and the full products list", async ({ page }, testInfo) => {
  await signIn(page);
  const name = `חלב-${testInfo.retry}-${Date.now() % 100000}`;

  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "מוצרי חלב וביצים" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("1");
  await page.getByLabel("כמה צריך שיהיה בבית").fill("6");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  // Three quick taps on +: one event.
  await page.goto("/inventory");
  const chip = page.getByRole("button", { name: `כמות: ${name}`, exact: true });
  await chip.click();
  const plus = page.getByRole("button", { name: `עוד: ${name}`, exact: true });
  for (let i = 0; i < 3; i++) await plus.click();
  await expect(chip).toHaveText("נשארו 4");
  await page.reload();
  await expect(chip).toHaveText("נשארו 4");

  // The full list has it, with the current quantity.
  await page.goto("/settings/audit?tab=items");
  await expect(page.getByTestId("items-filters")).toBeVisible();
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/tab=items.*q=/);
  await expect(page.getByTestId("items-row")).toHaveCount(1);
  await expect(page.getByTestId("items-row")).toContainText("4 מתוך 6");
  await expect(page.getByTestId("items-row")).toContainText("מוצרי חלב וביצים");

  // Delete: it stays in the full list as removed.
  await page.getByTestId("items-row").click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await page.goto("/settings/audit?tab=items");
  await expect(page.getByTestId("items-filters")).toBeVisible();
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/tab=items.*q=/);
  await expect(page.getByTestId("items-row")).toHaveCount(1);
  await expect(page.getByTestId("items-row")).toContainText("הוסר");

  await page.getByRole("link", { name: "היסטוריה" }).click();
  await expect(page.getByTestId("history-filters")).toBeVisible();
  await page.getByLabel("חלק באפליקציה").selectOption({ label: "מלאי וקניות" });
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/tab=history.*q=/);
  const rows = page.getByTestId("audit-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("מחק");
  await expect(rows.nth(1)).toContainText("שינה כמות");
  await expect(rows.nth(1)).toContainText("כמות: 1 ← 4");
  await expect(rows.nth(2)).toContainText("הוסיף");
  await shot(page, "audit-inventory");
});

test("the full products tab fits the phone even with a very long store name", async ({ page }, testInfo) => {
  await signIn(page);
  const name = `קפה לנדוור — פולים טריים מהקלייה השכונתית של רחוב דיזנגוף ${testInfo.retry}`.slice(0, 60);
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  try {
    await page.goto("/settings/audit?tab=items");
    await expect(page.getByTestId("items-filters")).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
  } finally {
    await page.goto("/settings/stores");
    await page.getByRole("link", { name }).first().click();
    await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(page).toHaveURL(/\/settings\/stores$/);
  }
});
