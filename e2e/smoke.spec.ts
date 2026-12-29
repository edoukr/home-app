import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("health endpoint is public", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect((await res.json()).status).toBe("ok");
});

test("Telegram webhook is reachable without login and refuses callers without the secret", async ({ request }) => {
  const res = await request.post("/api/telegram", { data: { callback_query: { id: "c", data: "ok:1" } }, maxRedirects: 0 });
  // No bot token in e2e: off (503). With one, a missing secret is 401. Never a redirect to login.
  expect([401, 503]).toContain(res.status());
});

test("home redirects to login when signed out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "התחברות עם Google" })).toBeVisible();
});

test("sections are private", async ({ page }) => {
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/login\?next=%2Fexpenses$/);
});

test("login shows error for blocked account", async ({ page }) => {
  await page.goto("/login?error=AccessDenied");
  await expect(page.getByText("לא ברשימה", { exact: false })).toBeVisible();
});

test("app opens full screen from the home screen: manifest and icons are public", async ({ page, request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: "בית", display: "standalone", start_url: "/", dir: "rtl", lang: "he" });
  for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  await page.goto("/login");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
});

test("privacy page is public (Google needs it for the Gmail connect)", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "פרטיות", level: 1 })).toBeVisible();
  await expect(page.getByText("Gmail", { exact: true })).toBeVisible();
});

test("unknown address shows a Hebrew page with a way home", async ({ page }) => {
  await signIn(page);
  const res = await page.goto("/nothing");
  expect(res?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "הדף לא נמצא" })).toBeVisible();
  await shot(page, "not-found");
  await page.getByRole("link", { name: "חזרה לבית" }).click();
  await expect(page).toHaveURL(/\/$/);
});
