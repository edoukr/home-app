import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, fillNeed, stockChip } from "./helpers";

async function addItem(page: Page, f: { name: string; place: string; amount: string; want?: string }) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(f.name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: f.place }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill(f.amount);
  if (f.want) await fillNeed(page, f.want);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
}

async function removeItem(page: Page, name: string) {
  await page.goto("/inventory");
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
  await expect(page).toHaveURL(/\/inventory(\?|$)/);
}

test("dashboard tiles filter the list and hide when empty", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const cheese = `גבינה ${id}`;
  await addItem(page, { name: milk, place: "מקרר", amount: "2" });
  await addItem(page, { name: cheese, place: "מקרר", amount: "0", want: "1" });
  // No count of what is at home: it was noise.
  await expect(page.getByText("בבית עכשיו")).toHaveCount(0);

  // Nothing is about to run out yet: no tile.
  await expect(page.getByTestId("tile-maybe")).toHaveCount(0);

  // "נגמר" lists the empty item, and tapping it filters the list to what is out.
  const out = page.getByTestId("tile-out");
  await expect(out).toContainText(cheese);
  await shot(page, "inventory-dashboard");
  // The card is the only summary and it opens the shopping list.
  await expect(out).toHaveAttribute("href", /\/inventory\/shopping/);
  await out.click();
  await expect(page).toHaveURL(/\/inventory\/shopping/);
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: milk, exact: true })).toBeVisible();

  for (const name of [milk, cheese]) await removeItem(page, name);
});

test("with 7 items out, the first pantry row is on the first screen", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const names = Array.from({ length: 7 }, (_, i) => `פריט ${i} ${id}`);
  for (const name of names) await addItem(page, { name, place: "מזווה", amount: "0", want: "1" });
  await page.goto("/inventory");

  // One summary; each empty row is rose, with only the "⋯" menu.
  await expect(page.getByTestId("tile-out")).toContainText("נגמר");
  await expect(page.getByText("דברים לקנות")).toHaveCount(0);
  await expect(stockChip(page, names[0])).toHaveClass(/inv-chip-low/);
  await expect(page.getByRole("button", { name: `פעולות: ${names[0]}`, exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: `קניתי: ${names[0]}`, exact: true })).toHaveCount(0);
  await expect(page.locator(".inv-item").first()).toBeInViewport();
  await shot(page, "pantry-top");

  for (const name of names) await removeItem(page, name);
});
