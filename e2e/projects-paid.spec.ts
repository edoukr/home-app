import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("ticking a priced to-buy item asks what was paid and logs an office expense; unticking removes it", async ({ page }) => {
  await signIn(page);
  const name = `אמבטיה ${uid()}`;
  const item = `אסלה ${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const projectUrl = page.url();

  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill(item);
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("1890");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByText(item)).toBeVisible();

  await buy.getByRole("checkbox", { name: new RegExp(item) }).click();
  const form = page.getByTestId("paid-form");
  await expect(form.getByLabel("כמה שילמנו?")).toHaveValue("1890");
  await shot(page, "project-paid-prompt");
  await form.getByLabel("כמה שילמנו?").fill("1750");
  await form.getByRole("button", { name: "שמירה" }).click();
  await expect(buy.getByRole("checkbox", { name: new RegExp(item) })).toBeChecked();
  await expect(buy.getByRole("checkbox", { name: new RegExp(item) })).toHaveAccessibleName(`${item} · ₪1,750`);

  await page.goto("/expenses");
  const row = page.getByText(`פרויקט: ${name} · ${item}`);
  await expect(row).toBeVisible();
  await shot(page, "expenses-project-item");

  await page.goto(projectUrl);
  await expect(buy.getByRole("checkbox", { name: new RegExp(item) })).toBeChecked();
  await buy.getByRole("checkbox", { name: new RegExp(item) }).click();
  await expect(buy.getByRole("checkbox", { name: new RegExp(item) })).not.toBeChecked();
  await page.goto("/expenses");
  await expect(page.getByText(`פרויקט: ${name} · ${item}`)).toHaveCount(0);
});

test("a bad amount shows an error and ticks nothing", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`שגיאת סכום ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("צינור");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("40");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await buy.getByRole("checkbox", { name: /צינור/ }).click();
  await page.getByTestId("paid-form").getByLabel("כמה שילמנו?").fill("abc");
  await page.getByTestId("paid-form").getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("paid-form").getByRole("alert")).toContainText("המחיר");
  await expect(buy.getByRole("checkbox", { name: /צינור/ })).not.toBeChecked();
});

test("the paid form opens under the item and the name stays on one line (#1240)", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`מרפסת ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("קרשי דק");
  await buy.getByLabel("מחיר (₪, לא חובה)").fill("2400");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await buy.getByRole("checkbox", { name: /קרשי דק/ }).click();
  const form = page.getByTestId("paid-form");
  await expect(form).toBeVisible();
  const text = buy.getByRole("button", { name: /עריכה: קרשי דק/ });
  const t = (await text.boundingBox())!;
  const f = (await form.boundingBox())!;
  expect(t.height).toBeLessThan(60);
  expect(f.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
  expect(f.width).toBeGreaterThan(200);
  await shot(page, "project-paid-form-layout");
});
