import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

// PRODUCT.md, Less text: a ניהול page has its title in the band and no second line under it.
const PAGES = [
  { path: "/settings/learned", title: "מה האפליקציה למדה" },
  { path: "/settings/shopping", title: "רשימת קניות" },
  { path: "/settings/gmail", title: "מייל" },
  { path: "/settings/riseup", title: "רייזאפ" },
  { path: "/settings/notifications", title: "התראות" },
  { path: "/settings/decisions", title: "החלטות" },
];

test("ניהול pages show only the title in the band", async ({ page }) => {
  await signIn(page);
  for (const p of PAGES) {
    await page.goto(p.path);
    const band = page.locator("header.room-header").first();
    await expect(band.getByRole("heading", { level: 1, name: p.title })).toBeVisible();
    await expect(band.locator("p")).toHaveCount(0);
  }
  await page.goto("/settings/shopping");
  await expect(page.locator(".field-hint")).toHaveCount(0);
  await shot(page, "settings-shopping-clean");
});

test("ניהול list rows are at least 56px tall", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  const rows = page.locator(".manage-row");
  await expect(rows.first()).toBeVisible();
  const heights = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  // Chrome can report 55.99997 for a 56px row: round off subpixel noise (#1604).
  for (const h of heights) expect(Math.round(h * 10) / 10).toBeGreaterThanOrEqual(56);
});

test("store form has no (לא חובה) on its section and fields", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/stores/new");
  await expect(page.getByRole("heading", { name: "מייל ואתר", exact: true })).toBeVisible();
  await expect(page.getByLabel("שולחי חשבוניות במייל")).toBeVisible();
  await expect(page.getByLabel("אתר", { exact: true })).toBeVisible();
  await expect(page.getByText("(לא חובה)")).toHaveCount(0);
});
