import { expect, test } from "@playwright/test";
import { pickCategory, shot, signIn, fillNeed, waitHydrated } from "./helpers";

// The fake Gemini (e2e/fake-riseup.mjs) reads any photo as a "שופרסל דיל" receipt:
// ₪87.40, 2 lines: "חלב תנובה 3%" and "במבה".
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("snap a receipt: pantry back in stock, the expense waits for the bank", async ({ page }) => {
  await signIn(page);
  // Bamba is in the pantry and ran out.
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill("במבה");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByText("עוד פרטים").click();
  await page.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await fillNeed(page, "2");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/, { timeout: 15_000 });

  await page.goto("/");
  await waitHydrated(page);
  // The phone camera opens from a file input (capture) on the button.
  await expect(page.getByTestId("receipt-file")).toHaveAttribute("capture", "environment");
  await expect(page.getByTestId("receipt-file")).toHaveAttribute("accept", "image/*");
  await page.getByTestId("receipt-file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });

  const review = page.getByTestId("receipt-review");
  await expect(review).toBeVisible({ timeout: 15_000 });
  await expect(review).toContainText("שופרסל דיל");
  await expect(review).toContainText("09/03/2026");
  await expect(page.getByTestId("receipt-total")).toHaveValue("87.4");
  await expect(page.getByTestId("receipt-item").first()).toHaveValue("חלב תנובה 3%");
  await shot(page, "receipt-photo-review");

  // Fix the total and drop one line, then save.
  await page.getByTestId("receipt-total").fill("87.5");
  await review.getByRole("button", { name: "להסיר חלב תנובה 3%" }).click();
  await page.getByTestId("receipt-save").click();
  // The bank is connected (RiseUp): no expense now, it comes with the charge.
  await expect(page.getByTestId("receipt-saved")).toContainText("נשמר: פריט אחד חזר למלאי. ההוצאה תיכנס עם החיוב מהבנק");

  // What this receipt changed: its own page, with the photo, the expense and each line.
  await page.getByTestId("receipt-details").click();
  await expect(page).toHaveURL(/\/inventory\/receipts\/p-/);
  const receiptUrl = page.url();
  await expect(page.getByRole("heading", { name: "שופרסל דיל" })).toBeVisible();
  await expect(page.getByTestId("receipt-facts")).toContainText("₪87.50");
  await expect(page.getByTestId("receipt-facts")).toContainText("09/03/2026");
  await expect(page.getByTestId("receipt-expense")).toHaveCount(0);
  await expect(page.locator(".receipt-line", { hasText: "במבה" })).toContainText("0 יח׳ ← 2 יח׳");
  // The photo is sent right after saving; it shows once it is in.
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("receipt-image")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  expect(await page.getByTestId("receipt-image").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await shot(page, "receipt-details");

  // The list of receipts (kitchen ⋯) leads to the same page.
  await page.goto("/inventory/receipts");
  const row = page.getByTestId("receipt-row").filter({ hasText: "₪87.50" }).first();
  await expect(row).toContainText("צילום");
  await expect(row).toContainText("פריט אחד חזר למלאי");
  await expect(row).toContainText("לא הגיע חיוב מהבנק");
  await shot(page, "receipts-list");
  // The receipt is from March: no charge came in 7 days, so the app asks. Adding makes the expense.
  await page.goto(receiptUrl);
  await expect(page.getByTestId("receipt-status")).toHaveText("לא הגיע חיוב מהבנק");
  await page.getByTestId("orphan-buttons").getByRole("button", { name: /להוסיף הוצאה של ₪87.50/ }).click();
  await expect(page.getByTestId("receipt-status")).toHaveText("נוספה כהוצאה");
  await expect(page.getByTestId("orphan-buttons")).toHaveCount(0);
  await expect(page.getByTestId("receipt-expense")).toHaveAttribute("href", /\/expenses\//);

  await page.goto("/expenses?month=2026-03");
  await expect(page.getByText("שופרסל דיל").first()).toBeVisible();
  await page.goto("/inventory");
  const item = page.locator(".inv-item", { has: page.getByRole("link", { name: "במבה", exact: true }) });
  await expect(item.getByTestId("stock-chip")).toHaveText("2 יח׳");
});

test("a receipt with no bank charge is asked about in the bank inbox; 'לא צריך' stops asking", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await waitHydrated(page);
  await page.getByTestId("receipt-file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("receipt-review")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("receipt-total").fill("61.30");
  await page.getByTestId("receipt-save").click();
  await expect(page.getByTestId("receipt-saved")).toContainText("ההוצאה תיכנס עם החיוב מהבנק");
  await page.getByTestId("receipt-details").click();
  await expect(page).toHaveURL(/\/inventory\/receipts\/p-/);
  const receiptUrl = page.url();

  await page.goto("/expenses");
  await expect(page.getByTestId("orphan-strip")).toContainText("בלי חיוב מהבנק");
  await page.getByTestId("orphan-strip").click();
  const mine = page.getByTestId("orphan-row").filter({ hasText: "₪61.30" }).first();
  await expect(mine).toContainText("לא הגיע חיוב מהבנק תוך שבוע");
  await shot(page, "inbox-orphan-receipts");
  await mine.getByRole("button", { name: /לא צריך/ }).click();
  await expect(page.getByTestId("orphan-row").filter({ hasText: "₪61.30" })).toHaveCount(0);
  await page.goto(receiptUrl);
  await expect(page.getByTestId("receipt-status")).toHaveText("בלי הוצאה");
});

test("the kitchen ⋯ sheet links to the receipts page", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByTestId("room-more").click();
  await page.getByRole("dialog").getByRole("link", { name: /קבלות/ }).click();
  await expect(page).toHaveURL(/\/inventory\/receipts\?from=%2Finventory/);
  await expect(page.getByRole("heading", { name: "קבלות" })).toBeVisible();
});

test("a receipt photo can only be added by a signed-in person, to a fresh receipt", async ({ page, request }) => {
  const anon = await request.put("/api/receipts/nope/photo", { data: "x", headers: { "content-type": "image/jpeg" }, maxRedirects: 0 });
  expect([307, 401]).toContain(anon.status());
  await signIn(page);
  expect((await page.request.put("/api/receipts/nope/photo", { data: "x", headers: { "content-type": "image/jpeg" } })).status()).toBe(404);
  expect((await page.request.get("/api/receipts/nope/photo")).status()).toBe(404);
  await page.goto("/inventory/receipts/p-nope");
  await expect(page.getByText(/לא נמצא|404/).first()).toBeVisible();
});

test("the receipt API needs a login and refuses other files", async ({ page, request }) => {
  const anon = await request.post("/api/receipt-photo", { data: "x", headers: { "content-type": "image/jpeg" }, maxRedirects: 0 });
  expect([307, 401]).toContain(anon.status());
  await signIn(page);
  const wrong = await page.request.post("/api/receipt-photo", { data: "x", headers: { "content-type": "text/plain" } });
  expect(wrong.status()).toBe(415);
});

test("a receipt that cannot be read: buttons stay put, type instead opens a new expense", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await waitHydrated(page);
  const button = page.getByTestId("receipt-button");
  const add = page.getByTestId("home-quick").getByRole("link", { name: "+ הוספת הוצאה" });
  const gap = async () => (await button.boundingBox())!.y - (await add.boundingBox())!.y;
  await expect(button).toBeVisible();
  // Let the home page settle (late data can render between the two) before measuring.
  await page.waitForLoadState("networkidle");
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const g = await gap();
      const stable = g === last;
      last = g;
      return stable;
    }, { intervals: [200], timeout: 10_000 })
    .toBe(true);
  const before = (await button.boundingBox())!;
  const gapBefore = await gap();
  await page.route("**/api/receipt-photo", (route) =>
    route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "לא הצלחתי לקרוא את הקבלה. אפשר לנסות שוב?" }) }),
  );
  await page.getByTestId("receipt-file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("receipt-error")).toContainText("לא הצלחתי לקרוא");
  const after = (await button.boundingBox())!;
  expect(Math.abs((await gap()) - gapBefore)).toBeLessThan(2);
  expect(Math.abs(after.width - before.width)).toBeLessThan(2);
  const note = (await page.getByTestId("receipt-note").boundingBox())!;
  expect(note.y).toBeGreaterThan(after.y + after.height - 1);
  await shot(page, "receipt-photo-error");
  await page.getByTestId("receipt-type-instead").click();
  await expect(page).toHaveURL(/\/expenses\/new/);
});
