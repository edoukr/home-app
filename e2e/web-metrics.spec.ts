import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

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
  await lcp("/inventory", 1200);
  await lcp("/inventory", 1600);
  await lcp("/expenses", 3100);
  await lcp("/projects", 5200);

  await page.goto("/settings/monitoring");
  const rows = page.getByTestId("speed-row");
  await expect(rows.first()).toContainText("/projects");
  await expect(rows.first()).toContainText("5.2 שנ׳");
  await expect(rows.first()).toHaveAttribute("data-rating", "poor");
  await expect(page.getByTestId("speed-row").filter({ hasText: "/inventory" })).toHaveAttribute("data-rating", "good");
  await expect(page.getByTestId("speed-row").filter({ hasText: "/expenses" })).toHaveAttribute("data-rating", "needs-work");

  const error = page.getByTestId("error-row").first();
  await expect(error).toContainText("שגיאת בדיקה e2e");
  await expect(error).toContainText("/expenses");
  await expect(error).toContainText("e2e");
  await page.getByRole("heading", { name: "מהירות באפליקציה" }).scrollIntoViewIfNeeded();
  await shot(page, "monitoring-frontend");
});

test("web metrics need a signed-in user and valid data", async ({ page, request }) => {
  const anon = await request.post("/api/web-metrics", { data: { type: "LCP", value: 1, page: "/" }, maxRedirects: 0 });
  expect(anon.status()).not.toBe(204);

  await signIn(page);
  const bad = await page.request.post("/api/web-metrics", { data: { type: "nope" } });
  expect(bad.status()).toBe(400);
});
