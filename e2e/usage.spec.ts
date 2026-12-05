import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("views, taps and backs are recorded and shown in ניטור", async ({ page }) => {
  await signIn(page);

  // Real use: open the monitoring page, press its back link, then leave (sends the batch).
  // A few times, so this real quick back stays in the top list next to other tests' backs.
  for (let i = 0; i < 4; i++) {
    await page.goto("/settings/monitoring");
    await page.locator("a.back").first().click();
    await expect(page).toHaveURL(/\/settings$/);
  }

  // A fixed batch with paths only this test uses, so the counts are exact.
  const events = [
    { t: "view", path: "/e2e-a", from: "" },
    { t: "view", path: "/e2e-b?day=2026-12-01&secret=1", from: "/e2e-a" },
    { t: "view", path: "/e2e-b?day=2026-12-01", from: "/e2e-a" },
    { t: "tap", name: "הוספה", href: "/e2e-b" },
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 1200 },
    // More quick backs, so /e2e-b stays in the top list next to other tests' backs.
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 800 },
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 900 },
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 1000 },
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 1100 },
    { t: "back", from: "/e2e-b", to: "/e2e-a", after: 20000 },
  ];
  const res = await page.request.post("/api/web-metrics", { data: { events } });
  expect(res.status()).toBe(204);
  // Other tests send real views too: add enough of ours that they lead every top list.
  // Views only: extra backs would push the real back press below out of "quick-backs".
  const filler = Array.from({ length: 25 }, () => ({ t: "view", path: "/e2e-b?day=2026-12-01", from: "/e2e-a" }));
  for (let i = 0; i < 12; i++) {
    expect((await page.request.post("/api/web-metrics", { data: { events: filler } })).status()).toBe(204);
  }
  const bad = await page.request.post("/api/web-metrics", { data: { events: [{ t: "nope" }] } });
  expect(bad.status()).toBe(400);

  await page.goto("/settings/monitoring?period=7d");
  const person = page.getByTestId("person-usage").filter({ has: page.locator("[data-testid=person-counts]") }).first();
  await expect(person).toHaveAttribute("data-user", "e2e");
  await expect(person.getByTestId("person-counts")).toContainText("צפיות");
  await expect(person.getByTestId("person-counts")).toContainText("חזרות אחורה");
  await expect(person.getByTestId("person-pages")).toContainText("/e2e-b?day=2026-12-01");
  await expect(person.getByTestId("person-pages")).not.toContainText("secret");
  await expect(person.getByTestId("person-flows")).toContainText("/e2e-a");
  await expect(page.getByTestId("quick-backs")).toContainText("/e2e-b?day=2026-12-01".split("?")[0]);

  // The real back press from the first step shows too (the beacon is async).
  await expect
    .poll(async () => {
      await page.reload();
      return (await page.getByTestId("quick-backs").textContent()) ?? "";
    })
    .toContain("/settings/monitoring");

  await page.getByRole("heading", { name: "שימוש באפליקציה" }).scrollIntoViewIfNeeded();
  await shot(page, "monitoring-usage");
});
