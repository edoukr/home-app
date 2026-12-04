import { expect, test } from "@playwright/test";

test("health endpoint is public", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect((await res.json()).status).toBe("ok");
});

test("home redirects to login when signed out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "התחברות עם Google" })).toBeVisible();
});

test("sections are private", async ({ page }) => {
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/login$/);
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
