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

test("שלי → מראה: light, dark or like the phone, kept on the next page", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/me");
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const theme = page.getByTestId("me-theme");
  await expect(theme.getByRole("heading", { name: "מראה" })).toBeVisible();
  await expect(page.getByTestId("theme-system")).toHaveAttribute("aria-pressed", "true");
  const light = await paper();

  await page.getByTestId("theme-dark").click();
  await expect(page.getByTestId("theme-dark")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByTestId("me-theme-status")).toHaveText("נשמר");
  const dark = await paper();
  expect(dark).not.toBe(light);
  await checkLayout(page);

  // The next page paints dark from the server, though the phone is light.
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await paper()).toBe(dark);

  // "בהיר" wins over a dark phone.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/me");
  await page.getByTestId("theme-light").click();
  await expect(page.getByTestId("me-theme-status")).toHaveText("נשמר");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await paper()).toBe(light);

  // Back to like the phone: no picked theme, the phone's dark shows.
  await page.getByTestId("theme-system").click();
  await expect(page.getByTestId("me-theme-status")).toHaveText("נשמר");
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  expect(await paper()).toBe(dark);
});

test("a theme picked on another phone reaches this one through the home screen", async ({ page, context }) => {
  await signIn(page, "partner@example.com");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/me");
  await page.getByTestId("theme-dark").click();
  await expect(page.getByTestId("me-theme-status")).toHaveText("נשמר");

  // A second phone: same sign-in, no theme cookie.
  await context.clearCookies({ name: "theme" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/me");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByTestId("theme-dark")).toHaveAttribute("aria-pressed", "true");

  // Leave it like the phone for the other tests.
  await page.getByTestId("theme-system").click();
  await expect(page.getByTestId("me-theme-status")).toHaveText("נשמר");
});
