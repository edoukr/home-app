import { expect, test } from "@playwright/test";
import { openAdd, shot, signIn, uid } from "./helpers";

test("meal ingredient ticks and task ticks answer at once; one tap refreshes few pages", async ({ page }) => {
  await signIn(page);
  const meal = `ארוחה ${uid()}`;
  const pepper = `פפריקה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(meal);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: meal })).toBeVisible();
  await openAdd(page, "+ מנה");
  await page.getByLabel("שם המנה").fill("שקשוקה");
  await page.getByLabel(/מרכיבים/).fill(pepper);
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  const chip = page.getByTestId(`ing-${pepper}`);
  await expect(chip).toBeChecked();

  // Hold every server answer back: the chip must flip before the server answers.
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/meals/**", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  const gets: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "GET" && req.headers()["rsc"]) gets.push(req.url());
  });
  await chip.click();
  await expect(chip).not.toBeChecked();
  await shot(page, "meal-chip-instant");
  release();
  await expect(chip).not.toBeChecked();
  await page.waitForTimeout(1000);
  // The bottom bar's prefetch of other rooms is the shared #707 issue; count the rest (was 19 in all).
  // Next repeats some prefetches itself, so count distinct pages.
  const own = new Set(gets.filter((u) => !/localhost:\d+\/(inventory|expenses|chores|smart-home)\?/.test(u)).map((u) => u.replace(/[?&]_rsc=.*/, "")));
  expect(own.size, [...own].join("\n")).toBeLessThanOrEqual(5);
  await page.unroute("**/meals/**");
  await page.reload();
  await expect(page.getByTestId(`ing-${pepper}`)).not.toBeChecked();
});

test("a prep task ticks at once", async ({ page }) => {
  await signIn(page);
  const meal = `ארוחה ${uid()}`;
  await page.goto("/meals/new");
  await page.getByLabel("שם הארוחה").fill(meal);
  await page.getByLabel("תאריך", { exact: true }).fill("11/12/2036");
  await page.getByLabel("שעה").fill("20:00");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name: meal })).toBeVisible();
  const task = `לשטוף ${uid()}`;
  await openAdd(page, "+ הכנה");
  await page.getByRole("region", { name: "הכנות" }).getByLabel("משימה", { exact: true }).fill(task);
  await page.getByRole("region", { name: "הכנות" }).getByRole("button", { name: "הוספה", exact: true }).click();
  const tick = page.getByRole("button", { name: `סימון כבוצע: ${task}` });
  await expect(tick).toHaveAttribute("aria-pressed", "false");
  await tick.click();
  await expect(tick).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: `סימון כבוצע: ${task}` })).toHaveAttribute("aria-pressed", "true");
});
