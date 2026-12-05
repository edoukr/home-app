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

test("project delete confirm keeps the item name readable on its own line", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`מחיקה ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  await page.getByRole("textbox").first().fill("לתלות מדף חדש");
  await page.getByRole("button", { name: /הוספה|שמירה/ }).first().click();
  await page.getByRole("button", { name: /^מחיקה/ }).first().click();
  const li = page.locator(".todo-items li", { has: page.locator(".confirm-inline") });
  const text = (await li.locator(".todo-text").boundingBox())!;
  const confirm = (await li.locator(".confirm-inline").boundingBox())!;
  expect(text.height).toBeLessThan(60);
  expect(confirm.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
  const b = (await page.getByRole("button", { name: "כן, למחוק" }).boundingBox())!;
  const nav = (await page.locator(".bottom-nav").boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 1);
});

test("amount fields are left-to-right so a minus stays in front", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  const amount = page.getByLabel("סכום (₪)");
  await amount.fill("-5");
  await expect(amount).toHaveCSS("direction", "ltr");
  await expect(amount).toHaveValue("-5");
});
