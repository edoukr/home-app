import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("plan a meal with guests: dishes, pantry matches, shopping list", async ({ page }) => {
  await signIn(page);

  // The pantry has tahini.
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("טחינה");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio", { name: "אחר" }).check();
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("כמות", { exact: true }).fill("2");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  // The meals tab starts empty.
  await page.goto("/meals");
  await expect(page.getByRole("heading", { name: "מטבח" })).toBeVisible();
  await expect(page.locator("header.room-header p")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ארוחות" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "+ ארוחה ←" }).click();

  // Create: name, our own date text, time, guests.
  await page.getByLabel("שם הארוחה").fill("ארוחת שישי");
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/[^/?]+/);
  await expect(page.getByRole("heading", { name: "ארוחת שישי" })).toBeVisible();
  await expect(page.getByText(/11\/12 · 20:00 · 8 אנשים/)).toBeVisible();

  // Two dishes.
  const addDish = async (name: string, ingredients: string) => {
    await page.getByLabel("שם המנה").fill(name);
    await page.getByLabel(/מרכיבים/).fill(ingredients);
    await page.getByRole("button", { name: "+ מנה" }).click();
    await expect(page.getByTestId("dishes").getByRole("heading", { name })).toBeVisible();
  };
  await addDish("סלט ירקות", "מלפפון\nעגבניות");
  await addDish("חומוס", "חומוס יבש, טחינה");

  // Pantry matches: tahini is in stock, the rest need buying.
  await expect(page.getByRole("button", { name: "טחינה: יש במזווה" })).toBeVisible();
  // The pantry amount is shown next to the ingredient (#370).
  await expect(page.getByTestId("pantry-טחינה")).toContainText("יש 2");
  await expect(page.getByRole("button", { name: "מלפפון: לקנות" })).toBeVisible();
  await expect(page.getByRole("button", { name: "עגבניות: לקנות" })).toBeVisible();
  await expect(page.getByRole("button", { name: "חומוס יבש: לקנות" })).toBeVisible();
  await expect(page.getByRole("link", { name: "3 נכנסו לרשימת הקניות ←" })).toBeVisible();

  // A tap flips it and the list follows.
  await page.getByRole("button", { name: "טחינה: יש במזווה" }).click();
  await expect(page.getByRole("link", { name: "4 נכנסו לרשימת הקניות ←" })).toBeVisible();
  await page.getByRole("button", { name: "טחינה: לקנות" }).click();
  await expect(page.getByRole("link", { name: "3 נכנסו לרשימת הקניות ←" })).toBeVisible();
  await shot(page, "meal-page");

  // The list has them under the meal.
  await page.getByRole("link", { name: "3 נכנסו לרשימת הקניות ←" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping/);
  // No separate meal block: the lines sit in their aisle group and say which meal they are for.
  await expect(page.getByText("לארוחת שישי").first()).toBeVisible();
  await expect(page.getByText("ארוחה: ארוחת שישי")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "שמירה במלאי" })).toHaveCount(0);
  await expect(page.getByText("עגבניות")).toBeVisible();
  await expect(page.getByText("חומוס יבש")).toBeVisible();

  // The row on the tab.
  await page.goto("/meals");
  const row = page.getByRole("link", { name: /ארוחת שישי/ });
  await expect(row).toContainText("11/12/2036 · 20:00 · 8 אנשים");
  await expect(row).toContainText("3 לקנות");

  // Delete (asks first) takes the lines off the list.
  await row.click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole("link", { name: /ארוחת שישי/ })).toHaveCount(0);
  await page.goto("/inventory/shopping");
  await expect(page.getByText("לארוחת שישי")).toHaveCount(0);

  // Remove the pantry item again.
  await page.goto("/inventory");
  await page.getByRole("link", { name: "טחינה", exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
});
