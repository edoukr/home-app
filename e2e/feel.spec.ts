import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * Hold the server's answer for `path` by a second, so we can see what the tap shows meanwhile.
 * Prefetches pass: they bring the loading screen, which is what a tap should show at once.
 */
async function slow(page: Page, path: RegExp) {
  await page.route(path, async (route) => {
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
}

test("bottom bar: the tapped room lights up and its loading band shows before the page arrives", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  // The loading screen also draws the plan for a moment: wait for the real home.
  await expect(page.locator("main:not([aria-busy]) .plan")).toBeVisible();
  // The rooms' loading screens come with the link prefetch, once the page has settled.
  await page.waitForLoadState("networkidle");
  await slow(page, /\/chores(\?|$)/);

  const nav = page.getByRole("navigation", { name: "חדרים" });
  await nav.getByRole("link", { name: "שירות" }).click();
  await expect(nav.getByRole("link", { name: "שירות" })).toHaveAttribute("data-active", "true", { timeout: 150 });
  await expect(page.locator(".bottom-nav-mark")).toHaveAttribute("data-tab", "/chores", { timeout: 150 });
  await expect(page.locator("[data-testid=route-loading] .room-header[data-paint=rose]")).toBeAttached({ timeout: 800 });

  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("kitchen tabs: the tapped tab is pressed at once and stays put while its page loads", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await expect(page.getByRole("button", { name: "מלאי" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  await slow(page, /\/inventory\/shopping/);

  await page.getByRole("button", { name: "קניות" }).click();
  await expect(page.getByRole("button", { name: "קניות" })).toHaveAttribute("aria-pressed", "true", { timeout: 150 });
  await expect(page).toHaveURL(/\/inventory\/shopping/);
  await expect(page.getByRole("button", { name: "קניות" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("route-loading")).toHaveCount(0);
});

test("home loads with the floor plan already there, its doors working", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.waitForLoadState("networkidle");
  await slow(page, /localhost:\d+\/(\?|$)/);
  await page.getByRole("navigation", { name: "חדרים" }).getByRole("link", { name: "בית" }).click();
  await expect(page.locator("[data-testid=route-loading] .plan")).toBeVisible({ timeout: 800 });
  await expect(page.getByTestId("home-date")).toBeVisible();
});

test.describe("with motion", () => {
  // Explicit: the machine's own setting (Windows "animation effects") would otherwise decide.
  test.use({ reducedMotion: "no-preference" });

  test("a new screen rises in", async ({ page }) => {
    await signIn(page);
    await page.goto("/expenses");
    const note = page.getByTestId("projects-note");
    await expect(note).toBeVisible();
    expect(await note.evaluate((el) => getComputedStyle(el).animationName)).toBe("rise-in");
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing moves", async ({ page }) => {
    await signIn(page);
    await page.goto("/expenses");
    const note = page.getByTestId("projects-note");
    await expect(note).toBeVisible();
    expect(await note.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  });
});
