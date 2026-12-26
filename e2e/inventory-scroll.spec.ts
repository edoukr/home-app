import { expect, test, type Page } from "@playwright/test";
import { signIn, uid } from "./helpers";

async function add(page: Page, name: string) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
}

async function remove(page: Page, name: string) {
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
}

test("saving an item goes back to the list where you were", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const base = uid();
  const names = Array.from({ length: 14 }, (_, i) => `${base} פריט ${i}`);
  for (const n of names) await add(page, n);
  await page.goto("/inventory");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const target = page.getByRole("link", { name: names[13], exact: true });
  await target.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await target.click();
  const renamed = `${names[13]} ב`;
  await page.getByLabel("שם").fill(renamed);
  await page.getByRole("button", { name: "שמירה" }).click();
  const edited = page.getByRole("link", { name: renamed, exact: true });
  await expect(edited).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expect(edited).toBeInViewport();
  for (const n of [...names.slice(0, 13), renamed]) await remove(page, n);
});
