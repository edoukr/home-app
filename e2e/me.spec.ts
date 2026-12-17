import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";
import { checkLayout } from "./layout";

test("שלי: my photo on home opens my own page, with my name, connections and home buttons", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/");

  // Next to "היי <שם>", at the inline-end of the title row. No Google photo in tests: the first letter.
  const me = page.getByTestId("home-me");
  await expect(me).toHaveAttribute("aria-label", "שלי");
  await expect(me.getByTestId("avatar-letter")).toHaveText("P");
  const title = (await page.getByTestId("home-greeting").boundingBox())!;
  const photo = (await me.boundingBox())!;
  expect(Math.abs(photo.y + photo.height / 2 - (title.y + title.height / 2))).toBeLessThan(title.height);
  expect(photo.x).toBeLessThan(title.x); // RTL: inline-end is the left.
  expect(photo.width).toBeGreaterThanOrEqual(44);

  await me.click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.locator('.room-header[data-paint="sky"] h1')).toHaveText("שלי");
  await expect(page.getByTestId("me-card").getByTestId("avatar-letter")).toHaveText("P");
  await expect(page.getByTestId("me-email")).toHaveText("partner@example.com");

  // Only my own things: my mail, no RiseUp (the house's token is the other person's), my home buttons.
  await expect(page.getByTestId("conn-gmail")).toContainText("מייל");
  await expect(page.getByTestId("conn-riseup")).toHaveCount(0);
  await expect(page.getByTestId("mine").getByRole("heading", { name: "במסך הבית שלי" })).toBeVisible();
  await expect(page.getByRole("button", { name: "התנתקות" })).toBeVisible();
  await shot(page, "me");
  await checkLayout(page);

  // Back goes home.
  await page.getByRole("link", { name: "→ כל החדרים" }).click();
  await expect(page).toHaveURL(/\/$/);
});
