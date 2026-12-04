import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const FAKE = "http://localhost:3101";

test("RiseUp: sync, approve one, ignore one, approve the rest, status", async ({ page }, testInfo) => {
  const year = 2019 + testInfo.retry;
  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=${year}`);
  await page.request.post(`${FAKE}/__expired?on=0`);

  // A hand-written expense of the same amount near the bank one: "already written" hint.
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("50");
  await page.getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("תאריך", { exact: true }).fill(`${year}-02-11`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // Settings: sync now.
  await page.goto("/settings");
  await expect(page.getByTestId("riseup-status")).toContainText("עוד לא סונכרן");
  await page.getByRole("button", { name: "סנכרן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText(/תנועות חדשות|אין תנועות חדשות/);
  await expect(page.getByTestId("riseup-status")).toContainText("הטוקן תקין");
  await expect(page.getByTestId("riseup-status")).toContainText("סנכרון אחרון: היום");

  // The strip on the expenses page leads to the inbox.
  await page.goto("/expenses");
  await page.getByTestId("inbox-strip").click();
  await expect(page).toHaveURL(/\/expenses\/inbox$/);
  const rows = page.getByTestId("inbox").getByRole("listitem");
  await expect(rows).toHaveCount(3);
  const shop = rows.filter({ hasText: "סופר שכונתי" });
  const food = rows.filter({ hasText: "מסעדה" });
  const coffee = rows.filter({ hasText: "קפה" });
  await expect(shop).toContainText("₪77.77");
  await expect(shop).toContainText(`10/02/${year}`);
  await expect(shop.getByLabel(/קטגוריה/)).toHaveValue("מכולת");
  await expect(food.getByLabel(/קטגוריה/)).toHaveValue("אוכל בחוץ");
  // Bank text is shown as text, never as HTML.
  await expect(food).toContainText("<b>x</b>");
  await expect(food.locator("b")).toHaveCount(0);
  await expect(coffee).toContainText("תשלום 2/6");
  await expect(coffee).toContainText("כנראה כבר נרשם");
  await expect(shop).not.toContainText("כנראה כבר נרשם");

  // Approve one with another category, ignore one.
  await shop.getByLabel(/קטגוריה/).selectOption("בית");
  await shop.getByRole("button", { name: /אישור/ }).click();
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasText: "מסעדה" }).getByRole("button", { name: /התעלם/ }).click();
  await expect(rows).toHaveCount(1);

  // Approve all.
  await page.getByRole("button", { name: /אשר הכול/ }).click();
  await expect(page.getByText("אין מה לאשר")).toBeVisible();

  // 50 (by hand) + 77.77 + 50 (approved). The ignored one is not counted.
  await page.goto(`/expenses?month=${year}-02`);
  await expect(page.getByTestId("month-total")).toHaveText("₪177.77");
  await expect(page.locator(".cat-bars li", { hasText: "בית" })).toContainText("₪77.77");
  await expect(page.getByText("סופר שכונתי · Test")).toBeVisible();
  await expect(page.getByText("מסעדה")).toHaveCount(0);
  await page.goto("/expenses");
  await expect(page.getByTestId("inbox-strip")).toHaveCount(0);

  // A second sync does not bring them back or change what was decided.
  await page.goto("/settings");
  await page.getByRole("button", { name: "סנכרן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("אין תנועות חדשות");

  // Expired token.
  await page.request.post(`${FAKE}/__expired?on=1`);
  await page.getByRole("button", { name: "סנכרן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("צריך לחדש טוקן בריסאפ");
  await expect(page.getByTestId("riseup-status")).toHaveAttribute("data-expired", "true");
  await page.request.post(`${FAKE}/__expired?on=0`);
});

test("RiseUp: the sync route needs a login or the scheduler token", async ({ page, request }) => {
  const anonymous = await request.post("/api/riseup/sync");
  expect(anonymous.status()).toBe(401);
  const fake = await request.post("/api/riseup/sync", { headers: { authorization: "Bearer not-a-google-token" } });
  expect(fake.status()).toBe(401);

  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=2018`);
  const res = await page.request.post("/api/riseup/sync");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true, fetched: 10, added: 3, updated: 0 });
});
