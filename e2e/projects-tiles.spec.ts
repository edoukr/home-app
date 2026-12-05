import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

async function count(page: Page, group: "active" | "waiting" | "done") {
  return Number(await page.getByTestId(`tile-${group}`).locator("strong").innerText());
}

async function addProject(page: Page, name: string, status: "רעיון" | "בעבודה") {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: status }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
}

test("workshop tiles count projects by status and filter the list", async ({ page }) => {
  await signIn(page);
  const stamp = Date.now();
  const working = `בעבודה ${stamp}`;
  const idea = `רעיון ${stamp}`;
  const finished = `גמור ${stamp}`;

  await addProject(page, idea, "רעיון");

  await addProject(page, working, "בעבודה");
  await addProject(page, finished, "בעבודה");
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");

  await page.goto("/projects");
  await expect(page.getByTestId("tile-active")).toContainText("בעבודה");
  await expect(page.getByTestId("tile-waiting")).toContainText("מחכים");
  await expect(page.getByTestId("tile-done")).toContainText("הושלמו");
  await expect(page.getByTestId("tile-done")).toContainText("השנה");
  // Other specs add projects in parallel, so counts can only be checked as "at least".
  expect(await count(page, "active")).toBeGreaterThanOrEqual(1);
  expect(await count(page, "waiting")).toBeGreaterThanOrEqual(1);
  expect(await count(page, "done")).toBeGreaterThanOrEqual(1);
  // No money on this page.
  await expect(page.locator(".proj-tiles")).not.toContainText("₪");
  await shot(page, "workshop-tiles");

  // Tap "בעבודה": only that group is listed.
  await page.getByTestId("tile-active").click();
  await expect(page).toHaveURL(/show=active/);
  await expect(page.getByTestId("tile-active")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("filtered-projects").getByText(working)).toBeVisible();
  await expect(page.getByText(idea)).toHaveCount(0);
  await expect(page.getByText(finished)).toHaveCount(0);

  // Another tile switches the group.
  await page.getByTestId("tile-done").click();
  await expect(page.getByTestId("filtered-projects").getByText(finished)).toBeVisible();
  await expect(page.getByText(working)).toHaveCount(0);

  // Tapping the chosen tile again shows everything.
  await page.getByTestId("tile-done").click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByTestId("active-projects").getByText(working)).toBeVisible();

  // The clear link does the same.
  await page.getByTestId("tile-waiting").click();
  await expect(page.getByTestId("filtered-projects").getByText(idea)).toBeVisible();
  await page.getByRole("link", { name: "הצגת הכל" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  // An unknown filter shows everything.
  await page.goto("/projects?show=nope");
  await expect(page.getByTestId("active-projects").getByText(working)).toBeVisible();
});
