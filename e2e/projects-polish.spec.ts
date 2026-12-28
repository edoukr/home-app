import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("project page: first-task focus, banner gone after a task, saved toast on edit, long task, budget line", async ({ page }) => {
  await signIn(page);
  const name = `סידורים ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await expect(page.getByText("הגעתם למקסימום: 80 תווים")).toHaveCount(0);
  await page.getByLabel("שם הפרויקט").fill("ב".repeat(100));
  await expect(page.getByLabel("שם הפרויקט")).toHaveValue("ב".repeat(80));
  await expect(page.getByText("הגעתם למקסימום: 80 תווים")).toBeVisible();
  await page.getByLabel("שם הפרויקט").fill(name);
  await expect(page.getByText("הגעתם למקסימום: 80 תווים")).toHaveCount(0);
  const note = page.locator("textarea[name=note]");
  await note.fill("ג".repeat(499));
  await expect(page.getByText("הגעתם למקסימום: 500 תווים")).toHaveCount(0);
  await note.fill("ג".repeat(600));
  await expect(note).toHaveValue("ג".repeat(500));
  await expect(page.getByText("הגעתם למקסימום: 500 תווים")).toBeVisible();
  await note.fill("קבלן");
  await expect(page.getByText("הגעתם למקסימום: 500 תווים")).toHaveCount(0);
  await page.getByLabel("תקציב", { exact: true }).fill("5000");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\?added=1$/);

  // The action is framed like the other toast buttons (not ink on ink).
  await expect(page.getByRole("link", { name: "הוספת משימה ראשונה" })).toHaveCSS("border-top-style", "solid");

  // One tap on "הוספת משימה ראשונה" puts the cursor in the task field.
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  const tasks = page.getByTestId("list-task");
  await expect(tasks.getByLabel("משימה חדשה")).toBeFocused();

  // A 200-character task is kept whole; at the limit a hint shows.
  const long = "א".repeat(200);
  await tasks.getByLabel("משימה חדשה").fill(long);
  await expect(tasks.getByText("הגעתם למקסימום: 200 תווים")).toBeVisible();
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText(long)).toBeVisible();

  // The "added" banner is gone once there is a task.
  await expect(page.getByText("הפרויקט נוסף")).toHaveCount(0);

  // The budget line keeps ₪ on the same side for both amounts.
  await expect(page.getByTestId("budget-text").locator("bdi")).toHaveText(["₪0", "₪5,000"]);

  // Saving an edit: toast, section closes, page is at the top.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("saved-toast")).toHaveText("נשמר");
  await expect(page.locator(".proj-edit")).not.toHaveAttribute("open", "");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByTestId("status-line")).toContainText("בעבודה");
  await shot(page, "project-saved");
});
