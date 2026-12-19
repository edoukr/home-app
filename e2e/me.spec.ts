import { createHash, randomBytes } from "node:crypto";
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
  await expect(page.getByTestId("home-greeting")).toBeVisible();
  await expect(me).toBeVisible();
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

test("שלי → Claude: shows my own connection and disconnects it", async ({ page }) => {
  // Connect partner's Claude through the real OAuth flow.
  const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
  const reg = await page.request.post("/api/mcp/oauth/register", { data: { redirect_uris: [CALLBACK], client_name: "Claude" } });
  const { client_id } = await reg.json();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const query = new URLSearchParams({ client_id, redirect_uri: CALLBACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s" });
  await signIn(page, "partner@example.com");
  await page.route("https://claude.ai/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await page.goto(`/mcp/authorize?${query}`);
  const sent = page.waitForRequest((r) => r.url().startsWith(CALLBACK));
  await page.getByRole("button", { name: "לאשר" }).click();
  const code = new URL((await sent).url()).searchParams.get("code")!;
  const tokens = await (await page.request.post("/api/mcp/oauth/token", {
    form: { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id, code_verifier: verifier },
  })).json();
  const ping = () => page.request.post("/api/mcp", { headers: { Authorization: `Bearer ${tokens.access_token}` }, data: { jsonrpc: "2.0", id: 1, method: "ping" } });
  expect((await ping()).status()).toBe(200);

  await page.goto("/me");
  await expect(page.getByTestId("conn-claude")).toContainText("מחובר");
  await expect(page.getByTestId("claude-how")).toHaveCount(0);
  await page.getByRole("button", { name: "נתק את Claude" }).click();
  await page.getByRole("button", { name: "כן, לנתק" }).click();

  await expect(page.getByTestId("conn-claude")).toContainText("לא מחובר");
  await expect(page.getByTestId("claude-how")).toContainText("/api/mcp");
  await checkLayout(page);
  expect((await ping()).status()).toBe(401);
});
