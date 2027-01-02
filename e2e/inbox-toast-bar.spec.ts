import { expect, test } from "@playwright/test";
import { clearInbox, shot, signIn, uid } from "./helpers";

const FAKE = "http://localhost:3101";

test("Bank inbox: the ignore toast sits above the approve bar (#1799)", async ({ page }, testInfo) => {
  const year = 2024 + testInfo.retry;
  const shopName = `סופר ${uid()}`;
  await signIn(page);
  await clearInbox(page);
  await page.request.post(`${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}`);
  await page.request.post(`${FAKE}/__expired?on=0`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").getByRole("link", { name: /לאישור/ })).toBeVisible();
  // A short screen makes the bar stick above the bottom nav, where the toast used to land.
  await page.setViewportSize({ width: 375, height: 380 });
  await page.goto("/expenses/inbox");
  const rows = page.getByTestId("inbox").getByRole("listitem").filter({ hasText: shopName });
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("button", { name: /התעלם/ }).click();
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toContainText("התעלמנו");
  const bar = page.getByTestId("inbox-actions");
  await expect(bar).toBeVisible();
  const t = (await toast.boundingBox())!;
  const b = (await bar.boundingBox())!;
  // Short pages leave the bar mid-screen; either way the two boxes never overlap.
  expect(t.y + t.height <= b.y + 1 || t.y >= b.y + b.height - 1).toBe(true);
  await shot(page, "inbox-toast-above-bar");
});
