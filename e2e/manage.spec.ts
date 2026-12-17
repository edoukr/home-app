import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("ניהול: grouped by task, values on the rows, version in ניטור", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");

  // Groups in order: connections, people, the house (with values), logs.
  await expect(page.getByRole("heading", { name: "חיבורים", level: 2 })).toBeVisible();
  const groups = ["חיבורים", "אנשים", "הבית", "יומנים"];
  await expect
    .poll(async () => (await page.getByRole("heading", { level: 2 }).allTextContents()).filter((t) => groups.includes(t)))
    .toEqual(groups);
  await expect(page.getByTestId("connections").getByRole("link", { name: /היסטוריית עדכונים|ניטור|פעולות/ })).toHaveCount(0);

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
