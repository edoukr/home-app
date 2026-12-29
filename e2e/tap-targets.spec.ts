import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("cancel links and delete buttons are at least 44px wide and tall", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  const cancel = page.getByRole("link", { name: "ביטול" });
  const box = (await cancel.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  await page.getByLabel("שם הפרויקט").fill(`יעד ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  await page.getByRole("textbox").first().fill("משימה");
  await page.getByRole("button", { name: /הוספה|שמירה/ }).first().click();
  const del = page.getByRole("button", { name: /^מחיקה/ }).first();
  await expect(del).toBeVisible();
  const d = (await del.boundingBox())!;
  expect(d.width).toBeGreaterThanOrEqual(44);
  expect(d.height).toBeGreaterThanOrEqual(44);
});

test("project item delete shows an undo toast above the bottom nav", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`מחיקה ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  await page.getByRole("textbox").first().fill("לתלות מדף חדש");
  await page.getByRole("button", { name: /הוספה|שמירה/ }).first().click();
  await page.getByRole("button", { name: /^מחיקה/ }).first().click();
  const toast = page.getByTestId("undo-toast");
  await expect(toast).toContainText("נמחק: לתלות מדף חדש");
  const b = (await toast.getByRole("button", { name: "ביטול" }).boundingBox())!;
  expect(b.height).toBeGreaterThanOrEqual(44);
  const nav = (await page.locator(".bottom-nav").boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 1);
});

test("amount fields are left-to-right so a minus stays in front", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  const amount = page.getByLabel("סכום", { exact: true });
  await amount.fill("-5");
  await expect(amount).toHaveCSS("direction", "ltr");
  await expect(amount).toHaveValue("-5");
});

test("home buttons are one line and 44px+ high at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.goto("/");
  for (const name of ["+ הוספת הוצאה", "רשימת קניות"]) {
    const box = (await page.getByRole("link", { name }).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThan(70);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});
