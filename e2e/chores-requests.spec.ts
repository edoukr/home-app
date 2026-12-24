import { expect, test } from "@playwright/test";
import { hydrateOnGoto, signIn } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

test("chores: one tick makes no week-day or pause requests in the background", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores");
  await page.waitForLoadState("networkidle");
  const button = page.getByRole("button", { name: /^סימון כבוצע: / }).last(); // not the first: other specs tick that one
  await expect(button).toBeVisible();

  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.resourceType() === "image") return;
    const u = new URL(r.url());
    urls.push(u.pathname + u.search);
  });
  await button.click();
  await page.waitForTimeout(3000);

  expect(urls.filter((u) => u.includes("day="))).toEqual([]);
  expect(urls.filter((u) => u.includes("/chores/pause"))).toEqual([]);
  expect(urls.filter((u) => u.startsWith("/?"))).toEqual([]); // no full home render
  for (const room of ["/inventory", "/expenses", "/smart-home"]) expect(urls.filter((u) => u.startsWith(room)), urls.join("\n")).toEqual([]);
  expect(new Set(urls).size, urls.join("\n")).toBe(urls.length); // each URL once
  expect(urls.length, urls.join("\n")).toBeLessThanOrEqual(5);

  await button.click(); // untick, so other specs see the chore as before
});
