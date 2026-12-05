import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

const FAKE = "http://localhost:3101";

// Named riseup2 so it runs after riseup.spec, which expects a fresh inbox with no remembered businesses.
test("RiseUp: a business approved before is remembered and approved in one tap", async ({ page }, testInfo) => {
  const year = 2012 + testInfo.retry;
  // Partner must have signed in once, so there is a second person to pick.
  await signIn(page, "partner@example.com");
  await signIn(page);
  await page.request.post(`${FAKE}/__expired?on=0`);
  // Start with an empty inbox: other tests leave rows from their own years.
  await page.goto("/expenses/inbox");
  const all = page.getByRole("button", { name: /אשר הכול/ });
  if (await all.count()) await all.click();
  await page.request.post(`${FAKE}/__reset?year=${year}`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();

  // Approve the shop with a category and payer. The app remembers both for this business.
  await page.goto("/expenses/inbox");
  const rows = page.getByTestId("inbox").getByRole("listitem");
  const shop = rows.filter({ hasText: "סופר שכונתי" });
  await shop.getByLabel(/קטגוריה/).selectOption("אוכל בחוץ");
  await shop.getByLabel(/מי שילם/).selectOption({ label: "Partner" });
  await shop.getByRole("button", { name: /^אישור/ }).click();
  await expect(shop).toHaveCount(0);

  // The same business comes again, plus a restaurant that is still new.
  await page.request.post(`${FAKE}/__reset?year=${year}`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();
  await page.goto("/expenses/inbox");
  const again = rows.filter({ hasText: "סופר שכונתי" });
  await expect(again).toContainText("מוכר מהפעם הקודמת");
  await expect(again.getByLabel(/קטגוריה/)).toHaveValue("אוכל בחוץ");
  await expect(again.getByLabel(/מי שילם/)).toHaveValue("partner@example.com");
  await expect(rows.filter({ hasText: "מסעדה" }).first()).not.toContainText("מוכר מהפעם הקודמת");
  await shot(page, "inbox-known");

  const known = page.getByRole("button", { name: /אישור כל המוכרים/ });
  await known.click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByTestId("flash-toast")).toContainText("נוספה הוצאה אחת");
  await page.goto("/expenses/inbox");
  await expect(rows.filter({ hasText: "סופר שכונתי" })).toHaveCount(0);
  await expect(rows.filter({ hasText: "מסעדה" }).first()).toBeVisible();
  await expect(known).toHaveCount(0);

  // Leave the inbox empty for other tests.
  await page.getByRole("button", { name: /אשר הכול/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});
