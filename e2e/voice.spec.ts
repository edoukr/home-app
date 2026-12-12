import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

// Chromium gives a fake microphone (see playwright.config.ts); the fake Gemini answers
// "נגמר החלב והלחם ושילמתי 40 בשוק במזומן" with two items and one expense.
test("say it: the app understands, shows it, and saves on one tap", async ({ page }) => {
  await signIn(page);
  await page.goto("/?mic=1");
  await expect(page.getByText("לחצו ותגידו מה נגמר, מה שילמתם, או מה לעשות בבית")).toBeVisible();

  await page.getByTestId("voice-button").click();
  await expect(page.getByRole("button", { name: "⏹ סיימתי" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.getByTestId("voice-button").click();

  const review = page.getByTestId("voice-review");
  await expect(review).toBeVisible();
  await expect(review.getByTestId("voice-item").first()).toHaveValue("חלב");
  await expect(review.getByTestId("voice-amount")).toHaveValue("40");
  await shot(page, "voice-review");

  // Fix one thing and drop another, then save.
  await review.getByTestId("voice-item").first().fill("חלב 3%");
  await review.getByRole("button", { name: "להסיר לחם" }).click();
  await page.getByTestId("voice-save").click();
  await expect(page.getByTestId("voice-saved")).toContainText("נשמר: פריט אחד ברשימת הקניות והוצאה אחת");

  await page.goto("/inventory/shopping");
  await expect(page.getByText("חלב 3%")).toBeVisible();
  await expect(page.getByText("לחם", { exact: true })).toHaveCount(0);
  await page.goto("/expenses");
  await expect(page.getByText("שוק, מזומן")).toBeVisible();
});

test("the manifest has the mic shortcut", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.shortcuts[0].url).toBe("/?mic=1");
});

test("the capture API needs a login and refuses other files", async ({ page, request }) => {
  const anon = await request.post("/api/capture", { data: "x", headers: { "content-type": "audio/webm" }, maxRedirects: 0 });
  expect([307, 401]).toContain(anon.status());
  await signIn(page);
  const wrong = await page.request.post("/api/capture", { data: "x", headers: { "content-type": "text/plain" } });
  expect(wrong.status()).toBe(415);
});

// Voice commands to the house are gone from the smart-home page (#839): no mic there.
test("the smart-home page has no voice button", async ({ page }) => {
  await signIn(page);
  await page.goto("/smart-home");
  await expect(page.getByRole("heading", { name: "בית חכם", level: 1 })).toBeVisible();
  await expect(page.getByTestId("voice-button")).toHaveCount(0);
});
