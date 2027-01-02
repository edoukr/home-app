import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("service tabs at 320px: one line each, equal width, 44px+ tall", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.goto("/projects");
  const group = page.getByRole("group", { name: "שירות" });
  const boxes = [];
  for (const name of ["היום", "כל המטלות", "פרויקטים", "ספר הבית"]) {
    const tab = group.getByRole("button", { name });
    await expect(tab).toBeVisible();
    const box = (await tab.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // One line: the text is no taller than a single line.
    const textHeight = await tab.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().height;
    });
    expect(textHeight).toBeLessThan(26);
    expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    boxes.push(box);
  }
  for (const b of boxes) expect(Math.abs(b.width - boxes[0].width)).toBeLessThan(1);
});
