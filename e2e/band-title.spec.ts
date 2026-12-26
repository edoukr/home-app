import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// PRODUCT.md, One layout for every room page: the band keeps one height; a long title stays on one line.
for (const width of [320, 412]) {
  test(`long ניהול titles stay on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await signIn(page);
    const heights: number[] = [];
    for (const path of ["/settings/learned", "/settings/syncs", "/settings/stores/new", "/settings/stores", "/settings/audit"]) {
      await page.goto(path);
      const band = page.locator("header.room-header").first();
      const h1 = band.locator("h1");
      const rects = await h1.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getClientRects().length;
      });
      expect(rects, path).toBe(1);
      expect(await h1.evaluate((el) => el.scrollWidth <= el.clientWidth), path).toBe(true);
      heights.push(Math.round((await band.boundingBox())!.height));
    }
    expect(new Set(heights).size, `band heights ${heights}`).toBe(1);
  });
}
