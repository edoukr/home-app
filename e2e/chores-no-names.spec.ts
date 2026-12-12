import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

// PRODUCT.md rules 1-2: chores never show who did what.
test("chores: no person's name on the chore screens", async ({ page }) => {
  // The first name shown for this account would be "partner" (email start).
  const person = "partner";
  await signIn(page, "partner@example.com");
  await page.goto("/chores/all");
  const name = "ניגוב משטחים";
  const circle = page.getByRole("button", { name: `סימון כבוצע: ${name}` });
  if ((await circle.getAttribute("aria-pressed")) !== "true") {
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
    await circle.click();
    await saved;
    await page.reload();
  }
  const row = page.getByTestId("chore-row").filter({ hasText: name }).first();
  await expect(row.getByTestId("done-line")).toHaveText("היום");
  await shot(page, "chores-done-no-name");
  await expect(page.locator("main")).not.toContainText(person);
  await page.goto("/chores");
  await expect(page.locator("main")).not.toContainText(person);
  await page.goto("/chores/all");
  await page.getByTestId("chore-row").filter({ hasText: name }).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/chores\/.+\/edit/);
  await expect(page.locator("main")).not.toContainText(person);
  // Put it back: other specs share this chore.
  await page.goto("/chores/all");
  const reset = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
  await circle.click();
  await reset;
});
