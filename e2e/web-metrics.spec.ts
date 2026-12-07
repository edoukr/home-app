import { expect, test } from "@playwright/test";
import { pickCategory, shot, signIn } from "./helpers";

test("ניטור shows page speed and browser errors", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");

  // Real reports from the browser: a browser error is sent right away.
  await page.evaluate(() => setTimeout(() => { throw new Error("שגיאת בדיקה e2e"); }));
  await expect
    .poll(async () => (await (await page.request.get("/settings/monitoring")).text()).includes("שגיאת בדיקה e2e"))
    .toBe(true);

  // Speed samples, as the browser would send them for other pages.
  const lcp = async (path: string, value: number) => {
    const res = await page.request.post("/api/web-metrics", { data: { type: "LCP", value, page: path } });
    expect(res.status()).toBe(204);
  };
  // Other tests also send real reports, so use page paths only this test uses.
  await lcp("/e2e-fast", 1200);
  await lcp("/e2e-fast", 1600);
  await lcp("/e2e-mid", 3100);
  await lcp("/e2e-slow", 60000);

  await page.goto("/settings/monitoring");
  const rows = page.getByTestId("speed-row");
  // Other tests send real reports too (and run at the same time): look only at this test's pages.
  const ours = rows.filter({ hasText: "/e2e-" });
  await expect(ours.first()).toContainText("/e2e-slow");
  await expect(ours.first()).toContainText("60 שנ׳");
  await expect(ours.first()).toHaveAttribute("data-rating", "poor");
  await expect(rows.filter({ hasText: "/e2e-fast" })).toHaveAttribute("data-rating", "good");
  await expect(rows.filter({ hasText: "/e2e-mid" })).toHaveAttribute("data-rating", "needs-work");

  const error = page.getByTestId("error-row").first();
  await expect(error).toContainText("שגיאת בדיקה e2e");
  await expect(error).toContainText("/expenses");
  await expect(error).toContainText("e2e");
  await page.getByRole("heading", { name: "מהירות באפליקציה" }).scrollIntoViewIfNeeded();
  await shot(page, "monitoring-frontend");
});

test("several taps send at most one report per metric", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  let reports = 0;
  const statuses: number[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/web-metrics") && r.method() === "POST") reports++;
  });
  page.on("response", (r) => {
    if (r.url().endsWith("/api/web-metrics")) statuses.push(r.status());
  });

  await signIn(page);
  const name = `בדיקת מדדים ${Date.now()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");

  const before = reports;
  const out = page.getByRole("button", { name: `נגמר: ${name}`, exact: true });
  const bought = page.getByRole("button", { name: `קניתי: ${name}`, exact: true });
  await out.click();
  await expect(bought).toBeVisible();
  await bought.click();
  await expect(out).toBeVisible();
  await out.click();
  await expect(bought).toBeVisible();
  await page.waitForTimeout(500);

  // At most one report per metric (LCP, INP, CLS, TTFB), however many taps.
  expect(reports - before).toBeLessThanOrEqual(4);
  expect(statuses).not.toContain(429);
  expect(errors.filter((e) => e.includes("web-metrics") || e.includes("429"))).toEqual([]);
});

test("web metrics need a signed-in user and valid data", async ({ page, request }) => {
  const anon = await request.post("/api/web-metrics", { data: { type: "LCP", value: 1, page: "/" }, maxRedirects: 0 });
  expect(anon.status()).not.toBe(204);

  await signIn(page);
  const bad = await page.request.post("/api/web-metrics", { data: { type: "nope" } });
  expect(bad.status()).toBe(400);
});
