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
  // What is left is the light prefetch of the bottom bar and the room tabs (#707 keeps those).
  expect(urls.length, urls.join("\n")).toBeLessThanOrEqual(8);

  await button.click(); // untick, so other specs see the chore as before
});
