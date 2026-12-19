import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("ניהול: grouped by task, values on the rows, version in ניטור", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");

  // Groups in order: the house (with values), the app, logs. People and connections live in "שלי".
  await expect(page.getByRole("heading", { name: "הבית", level: 2 })).toBeVisible();
  const groups = ["הבית", "האפליקציה", "יומנים"];
  await expect
    .poll(async () => (await page.getByRole("heading", { level: 2 }).allTextContents()).filter((t) => groups.includes(t)))
    .toEqual(groups);
  for (const gone of ["חיבורים", "אנשים", "במסך הבית שלי"]) await expect(page.getByRole("heading", { name: gone })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "התנתקות" })).toHaveCount(0);

  const house = page.getByTestId("home-settings");
  await expect(house.getByTestId("home-budgets")).toContainText(/₪[\d,.]+|לא הוגדר/);
  await expect(house.getByTestId("home-shopping")).toContainText(/מזהירה (\d+ ימים|יום אחד) לפני/);
  await expect(house.getByTestId("home-learned")).toContainText(/\d+ פריטים|פריט אחד/);
  const logs = page.getByTestId("logs");
  for (const name of ["פעולות", "היסטוריית עדכונים", "ניטור"]) await expect(logs.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("link", { name: "פרטיות" })).toHaveAttribute("href", "/privacy");
  await shot(page, "manage-grouped");

  // The version line lives in ניטור now.
  await logs.getByRole("link", { name: "ניטור" }).click();
  await expect(page.getByTestId("version")).toContainText("גרסה");
});
