import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test.use({ viewport: { width: 320, height: 640 } });

for (const [path, label] of [
  ["/settings/syncs", "סינון"],
  ["/settings/audit", "תצוגה"],
  ["/settings/monitoring", "תקופה"],
] as const) {
  test(`${path}: the filter is one joined control that fits 320px`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    const seg = page.getByRole("navigation", { name: label, exact: true });
    await expect(seg).toHaveClass(/\bseg\b/);
    const box = await seg.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    for (const link of await seg.getByRole("link").all()) {
      const b = await link.boundingBox();
      expect(b!.x).toBeGreaterThanOrEqual(-0.5);
      expect(b!.x + b!.width).toBeLessThanOrEqual(320.5);
      // The label is not cut off.
      expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    if (path === "/settings/audit") await shot(page, "audit-tabs");
  });
}
