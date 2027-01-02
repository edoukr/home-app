import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("paying for an item the other phone already bought says so and keeps its amount (#1825)", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`ברז ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  const item = `Grohe ${uid()}`;
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill(item);
  await buy.getByLabel("מחיר").fill("350.50");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText(item)).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The other phone opens the same page and buys it first.
  const other = await browser.newContext({ baseURL: "http://localhost:3100" });
  const phone = await other.newPage();
  await signIn(phone);
  await phone.goto(page.url());
  const otherBuy = phone.getByTestId("list-buy");
  await otherBuy.getByRole("checkbox", { name: new RegExp(item) }).click();
  await phone.getByTestId("paid-form").getByLabel("כמה שילמנו?").fill("340");
  await phone.getByTestId("paid-form").getByRole("button", { name: "שמירה" }).click();
  await expect(otherBuy.getByRole("checkbox", { name: new RegExp(item) })).toBeChecked();
  await other.close();

  // This page still shows it open.
  await buy.getByRole("checkbox", { name: new RegExp(item) }).click();
  const form = page.getByTestId("paid-form");
  await form.getByRole("button", { name: "שמירה" }).click();
  await expect(form.getByRole("alert")).toHaveText("כבר סומן כנקנה בטלפון השני (₪340)");
  await shot(page, "project-already-bought");
  await expect(buy.getByRole("checkbox", { name: new RegExp(item) })).toHaveAccessibleName(`${item} · ₪340`);
});
