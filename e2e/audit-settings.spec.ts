import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("settings: store and days changes show up under הגדרות", async ({ page }, testInfo) => {
  await signIn(page);
  const name = `סופר-${testInfo.retry}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  // Add a store, then change its kind and senders.
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("radio", { name: "אונליין" }).check();
  await page.getByLabel("שולחי חשבוניות במייל").fill("orders@shop-audit.com");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  // Inventory days, then back to the default.
  await page.goto("/settings/shopping");
  await page.getByLabel("ייגמר בתוך כמה ימים").fill("10");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("status")).toHaveText("נשמר");
  await page.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
  await page.getByRole("button", { name: "כן, לאפס" }).click();
  await expect(page).toHaveURL(/\/settings\/shopping$/);
  await expect(page.getByLabel("ייגמר בתוך כמה ימים")).toHaveValue("3");

  // Delete the store.
  await page.goto("/settings/stores");
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.goto("/settings");
  await page.getByRole("link", { name: "פעולות" }).click();
  await expect(page.getByTestId("history-filters")).toBeVisible();
  await page.getByLabel("חלק באפליקציה").selectOption({ label: "הגדרות" });
  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  const rows = page.getByTestId("audit-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("מחיקה");
  await expect(rows.nth(1)).toContainText("סוג: חנות ← אונליין");
  await expect(rows.nth(1)).toContainText("שולחי מייל: — ← orders@shop-audit.com");
  await expect(rows.nth(2)).toContainText("הוספה");

  // The days change and the reset are in the section too.
  await page.getByLabel("חיפוש").fill("הגדרות מלאי");
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(rows.first()).toContainText("ימים להתראה: 10 ← 3");
  await expect(rows.nth(1)).toContainText("ימים להתראה: 3 ← 10");

  await page.getByLabel("חיפוש").fill(name);
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(rows).toHaveCount(3);
  await shot(page, "audit-settings");
});

test("dark mode: actions log filters follow the theme", async ({ page }) => {
  await signIn(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/settings/audit?tab=history");
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe("dark");
  const select = await page.getByLabel("חלק באפליקציה").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(select).toBe("rgb(15, 46, 74)");
  const search = await page.getByRole("searchbox", { name: "חיפוש" }).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(search).toBe("rgb(15, 46, 74)");
  await shot(page, "audit-dark");
});
