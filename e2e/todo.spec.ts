import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

for (const [slug, title] of [
  ["inventory", "מלאי"],
  ["projects", "פרויקטים"],
  ["smart-home", "בית חכם"],
]) {
  test(`${slug} shows the to-do list`, async ({ page }) => {
    await signIn(page);
    await page.goto(`/${slug}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByLabel("משימה חדשה")).toBeVisible();
    await expect(page.getByText("עוד אין כאן כלום")).toHaveCount(0);
  });
}

test("add, check (moves to bottom), uncheck and delete", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  const add = async (text: string) => {
    await page.getByLabel("משימה חדשה").fill(text);
    await page.getByRole("button", { name: "הוספה" }).click();
    await expect(page.getByText(text)).toBeVisible();
  };
  await add("לצבוע את הקיר");
  await add("לקנות מברגה");

  const items = page.locator(".todo-items li");
  await expect(items.first()).toContainText("לצבוע את הקיר");

  await page.getByRole("checkbox", { name: "לצבוע את הקיר" }).click();
  await expect(page.getByRole("checkbox", { name: "לצבוע את הקיר" })).toBeChecked();
  await expect(items.last()).toContainText("לצבוע את הקיר");

  await page.getByRole("checkbox", { name: "לצבוע את הקיר" }).click();
  await expect(page.getByRole("checkbox", { name: "לצבוע את הקיר" })).not.toBeChecked();
  await expect(items.first()).toContainText("לצבוע את הקיר");

  await page.getByRole("button", { name: "מחיקה: לקנות מברגה" }).click();
  await expect(page.getByText("לקנות מברגה")).toHaveCount(0);
});

test("expenses has no to-do list", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await expect(page.getByLabel("משימה חדשה")).toHaveCount(0);
});
