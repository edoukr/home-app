import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("typing names back to back keeps focus and loses nothing", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/shopping");
  const box = page.getByRole("search", { name: "הוספה לרשימה" }).getByRole("textbox");
  const id = uid();
  const names = [`חומוס ${id}`, `פיתות ${id}`, `חלב ${id}`];
  await box.click();
  for (const n of names) {
    await box.pressSequentially(n);
    await box.press("Enter");
    await expect(box).toBeFocused();
    await expect(box).toBeEnabled();
  }
  for (const n of names) await expect(page.getByTestId("shopping-list").getByText(n)).toBeVisible();
  await shot(page, "shopping-fast-add");
});
