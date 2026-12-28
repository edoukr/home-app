import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("project forms: empty fields show our Hebrew error, not the browser bubble", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/new/);
  await expect(page.locator(".field-error").first()).toContainText("צריך שם");

  await page.getByLabel("שם הפרויקט").fill(`ריק ${uid()}`);
  await page.getByRole("radio", { name: "רעיון" }).check({ force: true });
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  const tasks = page.getByTestId("list-task");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.locator(".field-error")).toContainText("צריך טקסט");

  const costs = page.getByTestId("costs");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.locator(".field-error")).toBeVisible();

  // Task edit: clearing the text shows our error and ביטול stays reachable.
  await tasks.getByLabel("משימה חדשה").fill("לצבוע");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await tasks.getByText("לצבוע").click();
  await tasks.getByLabel("המשימה").fill("");
  await tasks.getByRole("button", { name: "שמירה" }).click();
  await expect(tasks.locator(".field-error")).toContainText("צריך טקסט");
  await expect(tasks.getByRole("button", { name: "ביטול" })).toBeVisible();
});
