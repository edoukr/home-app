import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

const FAKE = "http://localhost:3101";

test.afterEach(async ({ request }) => {
  await request.post(`${FAKE}/__monitoring?on=1`);
});

test("ניהול → ניטור shows server numbers and switches period", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "ניטור" }).click();
  await expect(page.getByRole("heading", { name: "ניטור" })).toBeVisible();

  await expect(page.getByTestId("tile-requests")).toContainText("2,400");
  await expect(page.getByTestId("tile-errors")).toContainText("0%");
  await expect(page.getByTestId("tile-p50")).toContainText("85 מ״ש");
  await expect(page.getByTestId("tile-p95")).toContainText("1.2 שנ׳");
  await expect(page.getByTestId("tile-starts")).toContainText("2");
  await expect(page.getByTestId("server-tiles").locator("svg polyline")).toHaveCount(5);
  await expect(page.getByTestId("cost-empty")).toContainText("אין נתוני עלות");
  await shot(page, "monitoring");

  await page.getByRole("link", { name: "7 ימים" }).click();
  await expect(page).toHaveURL(/period=7d/);
  await expect(page.getByTestId("tile-requests")).toContainText("2,800");
  await page.getByRole("link", { name: "30 יום" }).click();
  await expect(page.getByTestId("tile-requests")).toContainText("3,000");
});

test("monitoring without access says so", async ({ page, request }) => {
  await request.post(`${FAKE}/__monitoring?on=0`);
  await signIn(page);
  await page.goto("/settings/monitoring");
  await expect(page.getByTestId("server-empty")).toContainText("אין גישה למדדים עדיין");
});

test("monitoring shows usage: expenses, syncs, last opened", async ({ page, browser, baseURL }) => {
  // The RiseUp tests own the fake's token state: do not touch it here.

  // The partner opens the app in their own browser context. Sharing the admin's
  // page let the partner's session cookie overwrite the admin's now and then.
  const partnerContext = await browser.newContext({ baseURL });
  const partner = await partnerContext.newPage();
  await signIn(partner, "partner@example.com");
  await partner.goto("/");
  await expect(partner.getByTestId("home-greeting")).toBeVisible();
  await partnerContext.close();

  // The admin adds an expense by hand.
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום", { exact: true }).fill("42");
  await page.getByRole("radio", { name: "אחר" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // No sync here: other tests own the fake RiseUp data. Runs come from whatever they did.
  await page.goto("/settings/monitoring");
  await expect(page.getByRole("heading", { name: "שימוש", exact: true })).toBeVisible();
  await expect(page.getByTestId("usage-sources")).toContainText("ידני");
  await expect(page.getByTestId("usage-people")).toHaveCount(0);
  await expect(page.getByTestId("usage-syncs")).toContainText("רייזאפ");
  await expect(page.getByTestId("usage-syncs")).toContainText(/(ריצה אחת|\d+ ריצות), (כשל אחד|\d+ כשלים)/);
  await expect(page.getByTestId("usage-people-seen")).toHaveCount(0);
  await expect(page.getByText("נפתח לאחרונה")).toHaveCount(0);
  await expect(page.getByTestId("usage")).toContainText("קריאות Gemini");
  await page.getByTestId("usage").scrollIntoViewIfNeeded();
  await shot(page, "monitoring-usage");

  const title = await page.getByRole("heading", { name: "סנכרונים", exact: true }).boundingBox();
  const link = await page.getByRole("link", { name: "לכל הריצות" }).boundingBox();
  expect(Math.abs(link!.y + link!.height / 2 - (title!.y + title!.height / 2))).toBeLessThan(12);
  expect(link!.x).toBeLessThan(title!.x);

  await page.getByRole("link", { name: "לכל הריצות" }).click();
  await expect(page).toHaveURL(/\/settings\/syncs$/);
});

test("partner can open monitoring", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/settings/monitoring");
  await expect(page).toHaveURL(/\/settings\/monitoring$/);
});

test("the usage sheet can be written now from monitoring", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/monitoring");
  await expect(page.getByTestId("usage-sheet")).toContainText("כל לילה ב־03:00");
  await page.getByTestId("usage-sheet-now").click();
  // Outside Cloud Run the sheet is not written.
  await expect(page.getByRole("status").filter({ hasText: "רק כשהאפליקציה רצה בשרת" })).toBeVisible();
});
