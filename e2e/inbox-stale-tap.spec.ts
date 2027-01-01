import { expect, test } from "@playwright/test";
import { clearInbox, shot, signIn, uid } from "./helpers";

const FAKE = "http://localhost:3101";

test("Bank inbox: a tap on a row the other phone already decided says so (#1655)", async ({ page, context }, testInfo) => {
  const year = 2024 + testInfo.retry;
  const shopName = `סופר ${uid()}`;
  await signIn(page);
  await clearInbox(page);
  await page.request.post(`${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}`);
  await page.request.post(`${FAKE}/__expired?on=0`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").getByRole("link", { name: /לאישור/ })).toBeVisible();

  // Two phones on the same inbox.
  const other = await context.newPage();
  await page.goto("/expenses/inbox");
  await other.goto("/expenses/inbox");
  const mine = page.getByTestId("inbox").getByRole("listitem");
  const theirs = other.getByTestId("inbox").getByRole("listitem");
  await expect(mine).toHaveCount(3);
  await expect(theirs).toHaveCount(3);

  // 1. The other phone ignores the coffee; mine taps "אישור" on it.
  await theirs.filter({ hasText: "קפה" }).getByRole("button", { name: /התעלם/ }).click();
  await expect(theirs).toHaveCount(2);
  await mine.filter({ hasText: "קפה" }).getByRole("button", { name: /^אישור/ }).click();
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toContainText("⁨קפה⁩ כבר סומן ׳התעלם׳ בטלפון השני");
  await expect(mine).toHaveCount(2);
  await shot(page, "inbox-stale-ignored");

  // "להוסיף בכל זאת" makes it an expense now.
  await toast.getByRole("button", { name: "להוסיף בכל זאת" }).click();
  await expect(toast).toHaveCount(0);
  await page.goto("/expenses/inbox");
  await expect(mine.filter({ hasText: "קפה" })).toHaveCount(0);
  await page.goto(`/expenses?month=${year}-02`);
  await expect(page.getByText("קפה").first()).toBeVisible();

  // 2. The other phone approves the shop row as בית; mine taps "אישור" with מכולת.
  await page.goto("/expenses/inbox");
  await other.goto("/expenses/inbox");
  const shop = theirs.filter({ hasText: shopName });
  await shop.getByLabel(/קטגוריה/).selectOption("בית");
  await shop.getByRole("button", { name: /^אישור/ }).click();
  await expect(shop).toHaveCount(0);
  const myShop = mine.filter({ hasText: shopName });
  await myShop.getByLabel(/קטגוריה/).selectOption("מכולת");
  await myShop.getByRole("button", { name: /^אישור/ }).click();
  await expect(toast).toContainText(`⁨${shopName}⁩ כבר נוסף (בית)`);
  await expect(toast.getByRole("link")).toHaveAttribute("href", /^\/expenses\/.+/);
  await expect(toast.getByRole("button", { name: "להוסיף בכל זאת" })).toHaveCount(0);
  await shot(page, "inbox-stale-approved");
});
