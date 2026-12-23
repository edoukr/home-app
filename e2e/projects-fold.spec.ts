import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("done tasks fold under בוצעו after a reload", async ({ page }) => {
  await signIn(page);
  const name = `ריצוף ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const tasks = page.getByTestId("list-task");
  for (const t of ["למדוד", "לחתוך"]) {
    await tasks.getByLabel("משימה חדשה").fill(t);
    await tasks.getByRole("button", { name: "הוספה" }).click();
    await expect(tasks.getByText(t)).toBeVisible();
  }
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/projects/"));
  await tasks.getByRole("checkbox", { name: "למדוד" }).click();
  await saved;
  await expect(tasks.getByRole("checkbox", { name: "למדוד" })).toHaveAttribute("aria-checked", "true");
  // Ticking does not move the row; after a reload it is folded.
  await expect(page.getByTestId("folded-tasks")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("folded-tasks").locator("summary")).toHaveText("בוצעו");
  await expect(tasks.getByRole("checkbox", { name: "למדוד" })).toBeHidden();
  await page.getByTestId("folded-tasks").getByText(/^בוצעו/).click();
  await expect(tasks.getByRole("checkbox", { name: "למדוד" })).toBeVisible();
  // Unticking a folded task brings it back to the open list once saved.
  const unsaved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/projects/"));
  await tasks.getByRole("checkbox", { name: "למדוד" }).click();
  await unsaved;
  await expect(page.getByTestId("folded-tasks")).toHaveCount(0);
  await expect(tasks.getByRole("checkbox", { name: "למדוד" })).toHaveAttribute("aria-checked", "false");
  // It goes back to its own place (first, it was added first), not to the bottom.
  await expect(tasks.getByRole("checkbox").first()).toHaveAccessibleName("למדוד");
});
