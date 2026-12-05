import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function addItem(page: Page, f: { name: string; place: string; amount: string; want?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: f.place }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill(f.amount);
  if (f.want) await page.getByLabel("כמה צריך שיהיה בבית").fill(f.want);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
}

async function removeItem(page: Page, name: string) {
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
}

test("dashboard tiles show counts, filter the list, and hide when empty", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const cheese = `גבינה ${id}`;
  await page.goto("/inventory");
  const placeLink = () => page.getByTestId("tile-home").getByRole("link", { name: /^מקרר/ });
  const placeCount = async () => ((await placeLink().count()) === 0 ? 0 : Number(await placeLink().locator("strong").textContent()));
  const before = await placeCount();
  await addItem(page, { name: milk, place: "מקרר", amount: "2" });
  await addItem(page, { name: cheese, place: "מקרר", amount: "0", want: "1" });
  // The empty one is not at home.
  expect(await placeCount()).toBe(before + 1);

  // Nothing is about to run out yet: no tile.
  await expect(page.getByTestId("tile-maybe")).toHaveCount(0);

  // "נגמר" lists the empty item, and tapping it filters the list to what is out.
  const out = page.getByTestId("tile-out");
  await expect(out).toContainText(cheese);
  await shot(page, "inventory-dashboard");
  await out.click();
  await expect(page).toHaveURL(/show=out/);
  await expect(page.getByRole("link", { name: cheese, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: milk, exact: true })).toHaveCount(0);
  await page.getByTestId("clear-filter").click();
  await expect(page.getByRole("link", { name: milk, exact: true })).toBeVisible();

  // Tapping a place filters to that place.
  await placeLink().click();
  await expect(page).toHaveURL(/place=/);
  await expect(page.getByRole("link", { name: milk, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: cheese, exact: true })).toHaveCount(0);

  for (const name of [milk, cheese]) await removeItem(page, name);
});
