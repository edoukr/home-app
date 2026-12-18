import { expect, test } from "@playwright/test";
import { signIn, waitHydrated, shot } from "./helpers";

// "שמירה" stays at the bottom, where "+ הוצאה" was, without scrolling the form.
for (const [name, path] of [
  ["expense form", "/expenses/new"],
  ["budget form", "/expenses/budgets"],
] as const) {
  test(`${name}: שמירה is fixed at the bottom of the screen`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    await waitHydrated(page);
    const save = page.getByRole("button", { name: "שמירה" });
    await expect(save).toBeInViewport();
    const box = (await save.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(box.y + box.height).toBeGreaterThan(vh - 160);
    if (name === "budget form") await shot(page, "budget-save");
  });
}
