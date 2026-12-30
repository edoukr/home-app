import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

// After a delete the page of the deleted thing must not stay in history: back goes to the screen before the list.

test("kitchen: back after deleting an item skips the list shown twice, and the undo toast shows", async ({ page }) => {
  await signIn(page);
  const name = `טונה ${uid()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio").first().check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/");
  await page.getByRole("link", { name: "מטבח", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await page.getByRole("link", { name, exact: true }).first().click();
  await page.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(page).toHaveURL(/\/inventory\?undo=/);
  await expect(page.getByTestId("delete-toast")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("kitchen: back after deleting a meal skips the list shown twice", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "מטבח", exact: true }).click();
  await page.evaluate(() => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push("/meals"));
  await expect(page).toHaveURL(/\/meals$/);
  await page.evaluate(() => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push("/meals/new"));
  await expect(page).toHaveURL(/\/meals\/new/);
  await page.getByLabel("שם").first().fill(`ארוחה ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/meals\/(?!new)[^/?]+/);
  await page.getByRole("button", { name: "מחיקת הארוחה" }).click();
  await expect(page).toHaveURL(/\/meals(\?|$)/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/meals(\?|$)/);
});

test("projects: back after deleting a project skips the list shown twice", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: "שירות", exact: true }).click();
  await page.evaluate(() => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push("/projects"));
  await expect(page).toHaveURL(/\/projects$/);
  await page.evaluate(() => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push("/projects/new"));
  await page.getByLabel("שם הפרויקט").fill(`פרויקט ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/?]+/);
  await page.getByRole("button", { name: "מחיקת פרויקט" }).click();
  await page.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(page.getByTestId("deleted-toast")).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/\/projects(\?|$)/);
});
