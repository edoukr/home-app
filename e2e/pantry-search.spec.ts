import { expect, test, type Page } from "@playwright/test";
import { pickCategory, shot, signIn, needTick, stockChip } from "./helpers";

async function addItem(page: Page, name: string, place: string, category: string) {
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: place }).check();
  await pickCategory(page, category);
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("1");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
}

const row = (page: Page, name: string) => page.locator(".inv-item", { has: page.getByRole("link", { name, exact: true }) });

test("search filters the pantry, and נגמר puts the item on the list with undo", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const milk = `חלב ${id}`;
  const bread = `לחם ${id}`;
  await addItem(page, milk, "מקרר", "מוצרי חלב וביצים");
  await addItem(page, bread, "מזווה", "לחם ומאפים");

  const search = page.getByRole("searchbox", { name: "חיפוש במלאי" });
  await search.fill(milk);
  await expect(row(page, milk)).toBeVisible();
  await expect(row(page, bread)).toHaveCount(0);

  await search.fill("zzzz-none");
  await expect(page.getByTestId("no-match")).toBeVisible();

  // No match: add it to the list, or make a new pantry item, with the typed name (#368).
  const missing = `במבה ${id}`;
  await search.fill(missing);
  await expect(page.getByTestId("no-match")).toContainText("לא נמצא פריט בשם הזה");
  await shot(page, "pantry-search-none");
  await page.getByRole("button", { name: `הוספה לרשימת הקניות: ${missing}` }).click();
  await expect(page.getByTestId("add-status")).toHaveText("נוסף לרשימה");
  // The same tap again changes nothing, and says so (#1054).
  await page.getByRole("button", { name: `הוספה לרשימת הקניות: ${missing}` }).click();
  await expect(page.getByTestId("add-status")).toHaveText(`${missing} כבר ברשימה`);
  await page.getByRole("link", { name: `פריט חדש במלאי: ${missing}` }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?name=/);
  await expect(page.getByLabel("שם")).toHaveValue(missing);
  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: missing })).toBeVisible();
  await page.getByText(missing, { exact: true }).click();
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await page.getByRole("button", { name: "לא עכשיו" }).click();
  await page.goto("/inventory");
  await search.fill(milk);

  await search.fill(milk);
  // The menu works on a filtered list.
  await (await needTick(page, milk)).check();
  await expect(stockChip(page, milk)).toHaveClass(/inv-chip-low/);
  await shot(page, "pantry-search");
  await (await needTick(page, milk)).uncheck();
  await expect(stockChip(page, milk)).not.toHaveClass(/inv-chip-low/);

  await search.fill("");
  await expect(row(page, bread)).toBeVisible();
});
