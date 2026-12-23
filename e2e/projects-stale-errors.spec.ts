import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("project page: an old error line goes away on the next change or action", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`שגיאות ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  // A task add error goes away after ticking a task.
  const tasks = page.getByTestId("list-task");
  await tasks.getByLabel("משימה חדשה").fill("לצבוע");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByRole("checkbox", { name: "לצבוע" })).toBeVisible();
  await tasks.getByLabel("משימה חדשה").fill("   ");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.locator(".field-error")).toBeVisible();
  await tasks.getByRole("checkbox", { name: "לצבוע" }).click();
  await expect(tasks.getByRole("checkbox", { name: "לצבוע" })).toBeChecked();
  await expect(tasks.locator(".field-error")).toHaveCount(0);

  // A cost error goes away when a field is changed.
  const costs = page.getByTestId("costs");
  await costs.getByRole("textbox").first().fill("עבודה");
  await costs.getByRole("textbox").nth(1).fill("99999999");
  await costs.getByRole("button", { name: "הוספה" }).click();
  await expect(costs.locator(".field-error")).toContainText("גדול מדי");
  await costs.getByRole("textbox").first().fill("עבודה אחרת");
  await expect(costs.locator(".field-error")).toHaveCount(0);

  // A photo error goes away after the next photo action (here: a good photo).
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const pick = page.getByLabel(/^הוספת תמונה: /);
  await pick.setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await expect(page.getByTestId("photos").locator(".field-error")).toHaveText("זה לא קובץ תמונה");
  await pick.setInputFiles({ name: "ok.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("photos").locator(".field-error")).toHaveCount(0);
  await expect(page.getByTestId("photos").locator("img").first()).toBeVisible();
});
