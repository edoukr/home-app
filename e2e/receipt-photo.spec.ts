import { expect, test } from "@playwright/test";
import { pickCategory, shot, signIn, fillNeed } from "./helpers";

// The fake Gemini (e2e/fake-riseup.mjs) reads any photo as a "שופרסל דיל" receipt:
// ₪87.40, 2 lines: "חלב תנובה 3%" and "במבה".
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("snap a receipt: one expense, pantry back in stock", async ({ page }) => {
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
  await expect(page.getByTestId("receipt-saved")).toContainText("נשמר: הוצאה של ₪87.5, פריט אחד חזר למלאי");

  await page.goto("/expenses?month=2026-03");
  await expect(page.getByText("שופרסל דיל").first()).toBeVisible();
  await page.goto("/inventory");
  const row = page.locator(".inv-item", { has: page.getByRole("link", { name: "במבה", exact: true }) });
  await expect(row.getByTestId("stock-chip")).toHaveText("2 יח׳");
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
  const button = page.getByTestId("receipt-button");
  const add = page.getByTestId("home-quick").getByRole("link", { name: "+ הוספת הוצאה" });
  const gap = async () => (await button.boundingBox())!.y - (await add.boundingBox())!.y;
  await expect(button).toBeVisible();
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
