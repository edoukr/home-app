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

// The bedroom light is already off in the fake house, so specs running at the same time see no change.
test("say it to the house: it runs at once, shows what it did, and undo puts it back", async ({ page }) => {
  await signIn(page);
  await page.request.post("http://localhost:3101/__voice?home=1");
  await page.goto("/smart-home");
  await expect(page.getByText("לחצו ותגידו מה להדליק, לכבות או לכוון")).toBeVisible();

  await page.getByTestId("voice-button").click();
  await expect(page.getByRole("button", { name: "⏹ סיימתי" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.getByTestId("voice-button").click();

  const done = page.getByTestId("voice-home");
  await expect(done).toContainText("חדר שינה, תקרה: כבה");
  // Nothing to confirm: house commands are not a review.
  await expect(page.getByTestId("voice-review")).toHaveCount(0);
  // The line shows only after Home Assistant took the call.
  await shot(page, "voice-home");

  await page.getByTestId("voice-undo").click();
  await expect(page.getByTestId("voice-undone")).toHaveText("בוטל, הכל חזר כמו שהיה");
  await expect(page.getByTestId("voice-undo")).toHaveCount(0);
  await done.getByRole("button", { name: "עוד אחד" }).click();
  await expect(page.getByTestId("voice-button")).toHaveText("להגיד");
});
