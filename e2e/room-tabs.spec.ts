import { expect, test, type Page } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

/** Tabs are prefetched in full. Hold every request for `path` by a second: a page that still shows at once came from the prefetch. */
async function hold(page: Page, path: RegExp) {
  await page.route(path, async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
}

const ROOMS = [
  { href: "/expenses", title: "משרד", paint: "ochre", tabs: ["החודש", "מגמות", "חשבונות", "תקציב"] },
  { href: "/chores", title: "שירות", paint: "rose", tabs: ["היום", "כל המטלות", "פרויקטים", "ספר הבית"] },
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

test("משרד: a tab lights up and its page shows at once; back leaves the room", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.locator(".plan").getByRole("link", { name: /משרד/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.waitForLoadState("networkidle");
  await hold(page, /\/expenses\/trends/);

  await page.getByRole("button", { name: "מגמות", exact: true }).click();
  await expect(page.getByRole("button", { name: "מגמות", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 150 });
  await expect(page).toHaveURL(/\/expenses\/trends\?from=%2F$/, { timeout: 500 });
  await expect(page.locator("main:not([aria-busy])")).toBeVisible({ timeout: 500 });
  await expect(page.getByTestId("expenses-loading")).toHaveCount(0);
  await expect(page.locator("a.back")).toHaveCount(0);
  await page.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("משרד: the budget tab leads back to the month", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: /משרד/ }).first().click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.getByRole("button", { name: "תקציב", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses\/budgets\?from=%2Fexpenses$/);
  await expect(page.getByRole("heading", { name: "משרד", level: 1 })).toBeVisible();
  // Not saved here: budgets are shared by every spec. ביטול goes where save goes.
  await page.getByRole("link", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  // ביטול replaced the form: phone back leaves the room, it does not reopen the form.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("שירות: tabs switch pages in place and back goes home", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "חדרים" }).getByRole("link", { name: "שירות" }).click();
  await expect(page).toHaveURL(/\/chores$/);
  await page.getByRole("button", { name: "כל המטלות", exact: true }).click();
  await expect(page).toHaveURL(/\/chores\/all\?from=%2F$/);
  await page.getByRole("button", { name: "פרויקטים", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "פרויקטים", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "ספר הבית", exact: true }).click();
  await expect(page).toHaveURL(/\/house-book\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "שירות", level: 1 })).toBeVisible();
  await shot(page, "service-house-book-tab");
  // Tabs replace each other, so back never walks through them: it leaves the room.
  await expect(page.locator("a.back")).toHaveCount(0);
  await page.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

const STABLE = [
  { name: "משרד", start: "/expenses", tabs: ["החודש", "מגמות", "חשבונות", "תקציב"] },
  { name: "שירות", start: "/chores", tabs: ["היום", "כל המטלות", "פרויקטים", "ספר הבית"] },
  { name: "מטבח", start: "/inventory", tabs: ["מלאי", "קניות", "ארוחות"] },
];

for (const room of STABLE) {
  test(`${room.name}: the band and the tab row stay in the same place on every tab`, async ({ page }) => {
    await signIn(page);
    await page.goto(room.start);
    const tabs = page.locator(".room-tabs");
    const header = page.locator(".room-header");
    const top = async () => Math.round((await tabs.boundingBox())?.y ?? -1);
    const band = async () => Math.round((await header.boundingBox())?.height ?? -1);
    await page.evaluate(() => document.fonts.ready);
    let baseTop: number | undefined;
    let baseBand: number | undefined;
    for (const tab of room.tabs) {
      const button = page.getByRole("button", { name: tab, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("main:not([aria-busy])")).toBeVisible();
      await expect(tabs).toBeVisible();
      if (baseTop === undefined || baseBand === undefined) {
        // The first tab sets the reference once its layout has settled.
        await page.waitForLoadState("networkidle");
        baseTop = await top();
        baseBand = await band();
        continue;
      }
      // Layout may still be settling after the switch: poll, don't read once.
      await expect.poll(top).toBe(baseTop);
      await expect.poll(band).toBe(baseBand);
    }
  });
}
