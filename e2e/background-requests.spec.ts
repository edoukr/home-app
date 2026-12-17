import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("ticking a project task does not re-render home or refetch every room", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`רקע ${uid()}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const tasks = page.getByTestId("list-task");
  const task = `משימה ${uid()}`;
  await tasks.getByLabel("משימה חדשה").fill(task);
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText(task)).toBeVisible();
  await page.waitForLoadState("networkidle");

  const gets: { url: string; prefetch: boolean }[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && r.url().includes("_rsc")) {
      gets.push({ url: new URL(r.url()).pathname, prefetch: !!r.headers()["next-router-prefetch"] });
    }
  });
  await tasks.getByRole("checkbox", { name: task }).click();
  await expect(tasks.getByRole("checkbox", { name: task })).toBeChecked();
  await page.waitForLoadState("networkidle");

  expect(gets.filter((g) => g.url === "/" && !g.prefetch)).toHaveLength(0);
  expect(gets.length).toBeLessThanOrEqual(5);
});
