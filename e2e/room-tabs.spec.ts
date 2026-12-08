import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

/** Hold the page's answer by a second (prefetches pass), to see what the tap shows meanwhile. */
async function slow(page: Page, path: RegExp) {
  await page.route(path, async (route) => {
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
}

const ROOMS = [
  { href: "/expenses", title: "משרד", paint: "ochre", tabs: ["החודש", "מגמות", "חשבונות", "תקציב"] },
  { href: "/projects", title: "סדנה", paint: "sky", tabs: ["פרויקטים", "בית חכם"] },
  { href: "/chores", title: "שירות", paint: "rose", tabs: ["היום", "כל המטלות", "ספר הבית"] },
] as const;

test("each room has its tabs under the band, the first pressed in the room's paint", async ({ page }) => {
  await signIn(page);
  for (const room of ROOMS) {
    await page.goto(room.href);
    await expect(page.getByRole("heading", { name: room.title, level: 1 })).toBeVisible();
    const group = page.getByRole("group", { name: room.title });
    await expect(group.getByRole("button")).toHaveText([...room.tabs]);
    const first = group.getByRole("button", { name: room.tabs[0], exact: true });
    await expect(first).toHaveAttribute("aria-pressed", "true");
    // The pressed tab is painted like the band.
    const band = await page.locator(".room-header").evaluate((e) => getComputedStyle(e).backgroundColor);
    await expect(first).toHaveCSS("background-color", band);
    // Every tab is a full-size target and its label fits.
    for (const b of await group.getByRole("button").all()) {
      const box = (await b.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
  }
  await page.goto("/expenses");
  await shot(page, "office-tabs");
});

test("משרד: a tab lights up at once; while it loads the band and tabs stay put; back leaves the room", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.locator(".plan").getByRole("link", { name: /משרד/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.waitForLoadState("networkidle");
  await slow(page, /\/expenses\/trends/);

  await page.getByRole("button", { name: "מגמות", exact: true }).click();
  await expect(page.getByRole("button", { name: "מגמות", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 150 });
  const loading = page.getByTestId("expenses-loading");
  await expect(loading.locator(".room-header h1")).toHaveText("משרד", { timeout: 800 });
  await expect(loading.locator(".room-tab[aria-pressed=true]")).toHaveText("מגמות");

  await expect(page).toHaveURL(/\/expenses\/trends\?from=%2F$/);
  await expect(page.getByTestId("expenses-loading")).toHaveCount(0);
  await page.getByRole("link", { name: "→ כל החדרים" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("משרד: the budget tab leads back to the month", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await page.getByRole("button", { name: "תקציב", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets\?from=%2Fexpenses$/);
  await expect(page.getByRole("heading", { name: "משרד", level: 1 })).toBeVisible();
  // Not saved here: budgets are shared by every spec. ביטול goes where save goes.
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});

test("סדנה and שירות: tabs switch pages in place and back goes home", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "חדרים" }).getByRole("link", { name: "סדנה" }).click();
  await page.getByRole("button", { name: "בית חכם", exact: true }).click();
  await expect(page).toHaveURL(/\/smart-home\?from=%2F$/);
  await expect(page.getByRole("button", { name: "בית חכם", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "פרויקטים", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator("a.back")).toHaveCount(0);

  await page.getByRole("navigation", { name: "חדרים" }).getByRole("link", { name: "שירות" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  await page.getByRole("button", { name: "כל המטלות", exact: true }).click();
  await expect(page).toHaveURL(/\/chores\/all\?from=%2F$/);
  await page.getByRole("button", { name: "ספר הבית", exact: true }).click();
  await expect(page).toHaveURL(/\/house-book\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  await shot(page, "service-house-book-tab");
  // Tabs replace each other, so back never walks through them: it leaves the room.
  await page.getByRole("link", { name: "→ כל החדרים" }).click();
  await expect(page).toHaveURL(/\/$/);
});
