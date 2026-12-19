import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

const TABS = [
  { label: "בית", href: "/" },
  { label: "מטבח", href: "/inventory" },
  { label: "משרד", href: "/expenses" },
  { label: "שירות", href: "/chores" },
  { label: "בית חכם", href: "/smart-home" },
];

test("not shown on the login page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator(".bottom-nav")).toHaveCount(0);
});

test("bar is on every room, tabs are 44px+, and the current room is marked", async ({ page }) => {
  await signIn(page);
  const nav = page.getByRole("navigation", { name: "חדרים" });
  for (const path of ["/", "/inventory", "/expenses", "/projects", "/chores", "/smart-home"]) {
    await page.goto(path);
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(5);
    // The five cells must not push the page wider than the screen (#1100).
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(widths.scroll).toBe(widths.client);
    for (const link of await nav.getByRole("link").all()) {
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  // בית is at the inline-start (right in RTL).
  const home = (await nav.getByRole("link", { name: "בית", exact: true }).boundingBox())!;
  const service = (await nav.getByRole("link", { name: "שירות" }).boundingBox())!;
  expect(home.x).toBeGreaterThan(service.x);
});

for (const width of [320, 412]) {
  test(`at ${width}px: a label under each icon, 5 equal cells, the active one is filled`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await signIn(page);
    await page.goto("/expenses");
    const nav = page.getByRole("navigation", { name: "חדרים" });
    for (const t of TABS) await expect(nav.getByRole("link", { name: t.label, exact: true })).toContainText(t.label);
    // Labels stay on one line and are not cut off.
    const labels = await nav.locator("a > span").evaluateAll((els) =>
      els.map((el) => ({ h: el.getBoundingClientRect().height, clipped: el.scrollWidth > el.clientWidth })),
    );
    expect(labels).toHaveLength(5);
    // Every tab has an icon above its label, and the five cells are the same width.
    await expect(nav.locator("a > svg")).toHaveCount(5);
    const widths = await nav.getByRole("link").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    for (const l of labels) {
      expect(l.clipped).toBe(false);
      expect(l.h).toBeLessThan(20);
    }
    const boxes = await nav.getByRole("link").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height) };
      }),
    );
    expect(boxes).toHaveLength(5);
    for (const b of boxes) {
      expect(Math.abs(b.w - width / 5)).toBeLessThan(1);
      expect(b.h).toBeGreaterThanOrEqual(48);
    }
    await expect(nav.locator("[data-active=true]")).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "משרד" })).toHaveAttribute("data-active", "true");
    const fills = await nav.locator("a > svg").evaluateAll((els) => els.map((el) => el.getAttribute("fill")));
    expect(fills.filter((f) => f === "currentColor")).toHaveLength(1);
  });
}

test("tap each tab; the active one has aria-current", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "חדרים" });
  for (const t of [...TABS].reverse()) {
    await nav.getByRole("link", { name: t.label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${t.href === "/" ? "/$" : t.href + "$"}`));
    for (const other of TABS) {
      const link = nav.getByRole("link", { name: other.label, exact: true });
      if (other.href === t.href) await expect(link).toHaveAttribute("aria-current", "page");
      else await expect(link).not.toHaveAttribute("aria-current", "page");
    }
  }
});

test("kitchen sub-pages keep מטבח active, settings highlights nothing", async ({ page }) => {
  await signIn(page);
  const nav = page.getByRole("navigation", { name: "חדרים" });
  for (const path of ["/inventory/shopping", "/meals"]) {
    await page.goto(path);
    await expect(nav.getByRole("link", { name: "מטבח" })).toHaveAttribute("aria-current", "page");
  }
  await page.goto("/settings");
  await expect(nav).toBeVisible();
  await expect(nav.locator("[aria-current]")).toHaveCount(0);
});

test("the smart-home page highlights בית חכם", async ({ page }) => {
  await signIn(page);
  await page.goto("/smart-home");
  const nav = page.getByRole("navigation", { name: "חדרים" });
  await expect(nav.getByRole("link", { name: "בית חכם" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "שירות" })).not.toHaveAttribute("aria-current", "page");
});

test("home is one tap from a project page", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill("צביעת הסלון");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: "צביעת הסלון", level: 1 })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "חדרים" });
  await expect(nav.getByRole("link", { name: "שירות" })).toHaveAttribute("aria-current", "page");
  await shot(page, "bottom-nav");
  await nav.getByRole("link", { name: "בית", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});
