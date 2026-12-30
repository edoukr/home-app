import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// After a save the form must not stay in history: back goes to the screen before the form.

// Not an expense: other specs assert expense totals, and tests run in parallel on shared data.
test("store: back after save skips the blank form", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name: "+ מקום קנייה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores\/new/);
  await page.getByLabel("שם").first().fill(`חנות ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores(\?.*)?$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("store: back after edit-save and after delete leaves the list", async ({ page }) => {
  await signIn(page);
  const name = `חנות ${Date.now()}`;
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם").first().fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  // Edit, change nothing, save: one back leaves the list.
  await page.goto("/settings");
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores(\?.*)?$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
  // Delete: same.
  await page.getByRole("link", { name: "מקומות קנייה" }).click();
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("button", { name: "מחיקת מקום קנייה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/settings\/stores(\?.*)?$/);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("chore: save lands where the form was opened from (today), like ביטול", async ({ page }) => {
  await signIn(page);
  // The today empty state links here; it needs zero chores, which shared data can't give.
  await page.goto("/chores/new?from=%2Fchores");
  const name = `מטלה ${Date.now()}`;
  await page.getByLabel("שם המטלה").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  // Other specs count the seeded chores: remove ours.
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: name }).getByRole("link").click();
  await page.getByRole("button", { name: "מחיקת מטלה" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page).toHaveURL(/\/chores\/all$/);
  await expect(page.getByTestId("chore-row").filter({ hasText: name })).toHaveCount(0);
});

test("project: back after create skips the blank form", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.getByRole("link", { name: "+ פרויקט" }).click();
  await page.getByLabel("שם הפרויקט").fill(`חזרה ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/?]+/);
  await page.goBack();
  await expect(page).toHaveURL(/\/projects$/);
});

test("kitchen: back after adding an item goes to the stock list, not the form", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByRole("link", { name: "+ פריט" }).click();
  await page.getByLabel("שם").fill(`לחם ${Date.now()}`);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio").first().check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goBack();
  await expect(page).toHaveURL(/\/inventory$/);
});

test("kitchen: back after saving an item edit leaves the stock list", async ({ page }) => {
  await signIn(page);
  const name = `תה ${Date.now()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio").first().check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);

  await page.goto("/");
  await page.getByRole("link", { name: "מטבח" }).last().click();
  await expect(page).toHaveURL(/\/inventory$/);
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByLabel("שם").fill(`${name} ירוק`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await expect(page.getByRole("link", { name: `${name} ירוק`, exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);

  // Clean up.
  await page.goto("/inventory");
  await page.getByRole("link", { name: `${name} ירוק`, exact: true }).click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page.getByTestId("delete-toast")).toBeVisible();
});

test("meals: back after saving a meal edit leaves the meal", async ({ page }) => {
  await signIn(page);
  const name = `ארוחת חזרה ${Date.now()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(name);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/(?!new)[^/?]+/);
  await expect(page.getByRole("link", { name: "→ מטבח · ארוחות" })).toBeVisible();

  await page.goto("/meals");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("link", { name: "עריכה" }).click();
  await page.getByRole("button", { name: "עוד אדם" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/meals$/);

  // Clean up.
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page.getByTestId("meal-delete-toast")).toBeVisible();
});

test("expense: back after saving goes to home, not the month screen again", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "משרד" }).last().click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.getByRole("link", { name: "+ הוצאה" }).click();
  await page.getByLabel("סכום (₪)").fill("21");
  await page.getByRole("group", { name: "קטגוריה" }).getByRole("radio").first().check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByTestId("flash-toast")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("store: save and back stay in the app when the tab came from another site", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/stores");
  // Leave the app in the same tab, then open the form directly (bookmark / typed address).
  await page.goto("about:blank");
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם").first().fill(`חנות ${Date.now()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.goto("about:blank");
  await page.goto("/settings/stores/new");
  await page.getByRole("link", { name: /→/ }).first().click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
});
