import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, openAdd } from "./helpers";

/** The number in "3 דברים לקנות" on the pantry tab. */
async function pantryCount(page: Page): Promise<number> {
  await page.goto("/inventory");
  const tile = page.getByTestId("tile-out");
  if ((await tile.count()) === 0) return 0;
  const text = (await tile.getByRole("strong").textContent()) ?? "";
  return Number(/\d+/.exec(text)![0]);
}

test("meal and shopping list agree: bought stays bought, past meals stay off the list", async ({ page }) => {
  await signIn(page);
  const id = Date.now();
  const [lemon, butter, bread] = [`לימון ${id}`, `חמאה ${id}`, `לחם ${id}`];

  const newMeal = async (name: string, date: string) => {
    await page.goto("/meals/new");
    await page.getByLabel("שם הארוחה").fill(name);
    await page.getByLabel("תאריך", { exact: true }).fill(date);
    await page.getByLabel("שעה").fill("20:00");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  };
  const addDish = async (name: string, ingredients: string) => {
    await openAdd(page, "+ מנה");
    await page.getByLabel("שם המנה").fill(name);
    await page.getByLabel(/מרכיבים/).fill(ingredients);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
  };

  // A meal that already happened puts nothing on the list.
  const old = `ארוחה ישנה ${id}`;
  await newMeal(old, "28/11/2020");
  await addDish("מנה", `סוכר ${id}`);
  await page.goto("/inventory/shopping");
  await expect(page.getByText(`ארוחה: ${old}`)).toHaveCount(0);

  // A meal to come: tick two in the store and finish.
  const meal = `ארוחת חג ${id}`;
  await newMeal(meal, "11/12/2036");
  await addDish("שקשוקה", `${lemon}, ${butter}`);
  await page.goto("/inventory/shopping");
  await page.getByText(lemon, { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: lemon })).toBeChecked();
  await page.getByText(butter, { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: butter })).toBeChecked();
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
  // The bought one-offs are offered for the pantry once; skip it here.
  await expect(page.getByRole("group", { name: "לשמור במלאי?" })).toContainText(lemon);
  await shot(page, "shopping-save-offer");
  await page.getByRole("button", { name: "לא עכשיו" }).click();
  await expect(page.getByRole("group", { name: "לשמור במלאי?" })).toHaveCount(0);

  // Another dish: the bought ones do not come back.
  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(meal) }).click();
  await expect(page.getByRole("button", { name: `${lemon}: נקנה` })).toBeVisible();
  await addDish("לחם שום", bread);
  await expect(page.getByRole("link", { name: "אחד נכנס לרשימת הקניות ←" })).toBeVisible();
  await shot(page, "meal-bought");
  await page.goto("/inventory/shopping");
  await expect(page.getByRole("checkbox", { name: bread })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: lemon })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: butter })).toHaveCount(0);

  // A one-off line has no "save to pantry" link in the store; after shopping it is offered once.
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await page.goto("/inventory/shopping");
  await box.fill(`מתנה ${id}`);
  await box.press("Enter");
  await expect(page.getByRole("checkbox", { name: `מתנה ${id}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);
  await page.getByText(`מתנה ${id}`, { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: `מתנה ${id}` })).toBeChecked();
  await page.getByRole("button", { name: /סיימנו קניות/ }).click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  // The offer shows next to the undo toast, and nothing is pre-ticked.
  const offer = page.getByRole("group", { name: "לשמור במלאי?" });
  await expect(offer).toBeVisible();
  await offer.getByRole("checkbox", { name: `מתנה ${id}` }).check();
  await page.getByRole("button", { name: "שמירה במלאי", exact: true }).click();
  await expect(offer).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: `מתנה ${id}` })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: bread })).toBeVisible();
  await page.goto("/inventory");
  await expect(page.getByRole("link", { name: `מתנה ${id}`, exact: true }).first()).toBeVisible();
  await page.goto("/inventory/shopping");

  // The pantry tab counts every line of the list, meal lines included.
  // Other specs share the data, so read both until they agree.
  await expect
    .poll(async () => {
      await page.goto("/inventory/shopping");
      const lines = await page.getByRole("checkbox").count();
      return (await pantryCount(page)) - lines;
    })
    .toBe(0);
  await shot(page, "pantry-count");

  // Clean up.
  await page.getByRole("link", { name: `מתנה ${id}`, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await page.goto("/meals");
  for (const name of [meal, old]) {
    await page.getByRole("link", { name: new RegExp(name) }).click();
    await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
    await page.getByRole("button", { name: "כן, למחוק" }).click();
    await expect(page).toHaveURL(/\/meals$/);
  }
});
