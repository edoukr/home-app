import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

// The server clock is pinned to Wednesday 2026-12-02 12:00 (see playwright.config.ts).

test("chores: see 3 cards, done, undo, finish all, add, edit and delete", async ({ page }) => {
  await signIn(page);

  // The home card shows the next chore and links to מטלות.
  await page.goto("/");
  await expect(page.getByTestId("chore-home")).toContainText("כלים");

  await page.goto("/chores");
  await expect(page.getByRole("heading", { name: "היום", level: 1 })).toBeVisible();
  await expect(page.getByTestId("chores-date")).toHaveText("יום רביעי, 2 בדצמבר");
  const cards = page.getByTestId("chore-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("כלים");
  await expect(page.getByText("עוד 1 ←")).toBeVisible();
  // The week row has 7 dots, today is dashed, and nothing says "overdue".
  await expect(page.locator(".chore-dot")).toHaveCount(7);
  await expect(page.locator('.chore-dot[data-today="true"]')).toHaveCount(1);
  await expect(page.getByText("באיחור")).toHaveCount(0);
  const box = await cards.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(72);
  const button = page.getByRole("button", { name: "סימון כבוצע: כלים" });
  const buttonBox = await button.boundingBox();
  expect(buttonBox!.width).toBeGreaterThanOrEqual(52);
  await shot(page, "chores-today");

  // Done shows the toast; undo brings it back.
  await button.click();
  await expect(page.getByRole("status")).toContainText("יופי! כלים ✓");
  await expect(page.getByTestId("week-line")).toHaveText("השבוע עשיתם דבר אחד ביחד");
  await page.getByRole("button", { name: "בטל" }).click();
  await expect(page.getByRole("button", { name: "סימון כבוצע: כלים" })).toBeEnabled();
  await expect(page.getByTestId("week-line")).toHaveCount(0);

  // Finish all 3.
  for (const name of ["כלים", "ניגוב משטחים", "שואב אבק"]) {
    await page.getByRole("button", { name: `סימון כבוצע: ${name}` }).click();
    await expect(page.getByRole("button", { name: `סימון כבוצע: ${name}` })).toBeDisabled();
  }
  await expect(page.getByTestId("chore-clear")).toHaveText("הכול נקי להיום");
  await expect(page.getByTestId("week-line")).toHaveText("השבוע עשיתם 3 דברים ביחד");
  await expect(cards).toHaveCount(3);
  // One optional bonus chore.
  await expect(page.getByRole("button", { name: "סימון כבוצע: כביסה" })).toBeVisible();
  await shot(page, "chores-clear");

  // Reload keeps the same 3 done cards.
  await page.reload();
  await expect(page.getByTestId("chore-clear")).toBeVisible();
  await expect(cards).toHaveCount(3);

  // The home card has nothing worn left among today's cards.
  await page.goto("/");
  await expect(page.getByTestId("chore-home")).toContainText("הכול נקי להיום");

  // All chores: grouped, add one.
  await page.goto("/chores");
  await page.getByRole("link", { name: /עוד \d+ ←|כל המטלות ←/ }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByRole("heading", { name: "כל יום-יומיים" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "פעם בכמה זמן" })).toBeVisible();
  await expect(page.getByTestId("chore-row")).toHaveCount(14);
  await shot(page, "chores-all");

  await page.getByRole("link", { name: "+ מטלה חדשה" }).click();
  await page.getByLabel("שם המטלה").fill("מדיח כלים");
  await page.getByRole("button", { name: "לעיתים קרובות" }).click();
  await expect(page.getByLabel("מספר ימים")).toHaveValue("2");
  await page.getByLabel("מספר ימים").fill("3");
  await page.getByRole("radio", { name: "קטנה" }).check();
  await page.getByLabel("דקות (לא חובה)").fill("10");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(15);
  await expect(page.getByTestId("chore-row").filter({ hasText: "מדיח כלים" })).toContainText("כל 3 ימים · 10 דק׳");

  // A bad number shows an error and saves nothing.
  await page.getByRole("link", { name: "+ מטלה חדשה" }).click();
  await page.getByLabel("שם המטלה").fill("בדיקה");
  await page.getByLabel("מספר ימים").fill("0");
  await page.getByRole("radio", { name: "גדולה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".field-error")).toContainText("מספר ימים");
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(15);

  // Edit, then delete (only inside edit, at the bottom). Save and delete return to the list.
  await page.getByTestId("chore-row").filter({ hasText: "מדיח כלים" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "עריכת מטלה" })).toBeVisible();
  await page.getByLabel("שם המטלה").fill("מדיח");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row").filter({ hasText: "מדיח" })).toHaveCount(1);

  await page.getByTestId("chore-row").filter({ hasText: "מדיח" }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row")).toHaveCount(14);
});
