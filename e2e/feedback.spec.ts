import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("feedback: send from any screen, issue gets the text, page and sender", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByRole("button", { name: "משוב" }).click();
  await page.getByRole("button", { name: "שליחה" }).click();
  // Empty text is blocked by the browser; the sheet stays open.
  await expect(page.getByRole("dialog", { name: "משוב" })).toBeVisible();

  await page.getByLabel("מה תרצו לספר לנו?").fill("אפשר להגדיל את הכפתור של הכמות?");
  await shot(page, "feedback");
  await page.getByRole("button", { name: "שליחה" }).click();
  await expect(page.getByTestId("feedback-sent")).toBeVisible();

  const state = await (await page.request.get("http://localhost:3101/__state")).json();
  const issue = state.issues.at(-1);
  expect(issue.labels).toEqual(["feedback"]);
  expect(issue.title).toBe("אפשר להגדיל את הכפתור של הכמות?");
  expect(issue.body).toContain("`/inventory`");
  expect(issue.body).toMatch(/שולח\/ת: \S+/);
});

test("feedback: opening the form scrolls it above the bottom nav and focuses the text", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByRole("button", { name: "משוב" }).click();
  const box = (await page.getByRole("dialog", { name: "משוב" }).boundingBox())!;
  const nav = (await page.locator(".bottom-nav").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(nav.y + 1);
  await expect(page.getByLabel("מה תרצו לספר לנו?")).toBeFocused();
});
