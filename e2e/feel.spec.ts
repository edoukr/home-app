import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * Rooms are prefetched in full once a page settles. After that, hold every request for `path`
 * by a second: if the tapped page still shows at once, it came from the prefetch, not the server.
 */
async function hold(page: Page, path: RegExp) {
  await page.route(path, async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
}

test("bottom bar: the tapped room lights up and opens at once, no empty loading screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.locator("main:not([aria-busy]) .plan")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await hold(page, /\/chores(\?|$)/);

  const nav = page.getByRole("navigation", { name: "חדרים" });
  await nav.getByRole("link", { name: "שירות" }).click();
  await expect(nav.getByRole("link", { name: "שירות" })).toHaveAttribute("data-active", "true", { timeout: 150 });
  await expect(page.locator(".bottom-nav-mark")).toHaveAttribute("data-tab", "/chores", { timeout: 150 });
  // The real page (its day title, which the loading screen does not have), well before the held answer could come.
  await expect(page.getByTestId("day-title")).toBeVisible({ timeout: 500 });
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("floor plan: a room opens at once, its page already there", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.locator("main:not([aria-busy]) .plan")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await hold(page, /\/chores(\?|$)/);
  await page.locator(".plan").getByRole("link", { name: /שירות/ }).click();
  await expect(page.getByRole("button", { name: "כל המטלות", exact: true })).toBeVisible({ timeout: 500 });
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("kitchen tabs: the tapped tab is pressed and its page shows at once", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await expect(page.getByRole("button", { name: "מלאי" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  // The tab loads in full when a finger touches it (#1132), not in the background before.
  await page.getByRole("button", { name: "קניות" }).dispatchEvent("pointerdown");
  await page.waitForTimeout(1500);
  await page.waitForLoadState("networkidle");
  await hold(page, /\/inventory\/shopping/);

  await page.getByRole("button", { name: "קניות" }).click();
  await expect(page.getByRole("button", { name: "קניות" })).toHaveAttribute("aria-pressed", "true", { timeout: 150 });
  await expect(page).toHaveURL(/\/inventory\/shopping/, { timeout: 500 });
  await expect(page.locator("main:not([aria-busy])")).toBeVisible({ timeout: 500 });
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("home opens at once from a room, rooms and numbers already there", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.waitForLoadState("networkidle");
  const home = page.getByRole("navigation", { name: "חדרים" }).getByRole("link", { name: "בית", exact: true });
  // Home loads in full when a finger touches its tab (#707), not in the background before.
  await home.dispatchEvent("pointerdown");
  await page.waitForTimeout(1500);
  await page.waitForLoadState("networkidle");
  await hold(page, /localhost:\d+\/(\?|$)/);
  await home.click();
  await expect(page.getByTestId("home-greeting")).toBeVisible({ timeout: 500 });
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("a slow page shows its blank rows only after a moment, never as a flash", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  // The loading screen's markup, as route-loading.tsx draws it.
  const delay = await page.evaluate(() => {
    const main = document.createElement("main");
    main.setAttribute("aria-busy", "true");
    main.innerHTML = '<ul class="loading-rows"><li class="loading-row"></li></ul>';
    document.body.append(main);
    return getComputedStyle(main.querySelector(".loading-rows")!).animationDelay;
  });
  expect(delay).toBe("0.25s");
});

test.describe("with motion", () => {
  // Explicit: the machine's own setting (Windows "animation effects") would otherwise decide.
  test.use({ reducedMotion: "no-preference" });

  test("a new screen rises in", async ({ page }) => {
    await signIn(page);
    await page.goto("/expenses");
    // The loading screen (aria-busy) has its own fade-in rows: wait for the real page.
    const note = page.locator('main:not([aria-busy="true"]) > :not(.room-header, .back, .toast, .room-tabs, .plan)').first();
    await expect(note).toBeAttached();
    expect(await note.evaluate((el) => getComputedStyle(el).animationName)).toBe("rise-in");
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing moves", async ({ page }) => {
    await signIn(page);
    await page.goto("/expenses");
    const note = page.locator('main:not([aria-busy="true"]) > :not(.room-header, .back, .toast, .room-tabs, .plan)').first();
    await expect(note).toBeAttached();
    expect(await note.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  });
});
