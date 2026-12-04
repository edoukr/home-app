import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("signed-in user sees the floor plan", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "היי Test" })).toBeVisible();
  await expect(page.getByRole("link", { name: /הוצאות/ })).toBeVisible();
});

test("signed-in user can open a room", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("link", { name: /הוצאות/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByRole("heading", { name: "הוצאות" })).toBeVisible();
});

test("unknown email cannot use the test sign-in", async ({ page }) => {
  await signIn(page, "stranger@example.com");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

for (const width of [320, 375, 430]) {
  test(`room titles fit their rooms at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page);
    await page.goto("/");
    // Each room's title must sit fully inside its room (doors may overhang the walls).
    const overflowing = await page.locator(".room").evaluateAll((rooms) =>
      rooms
        .filter((room) => {
          const r = room.getBoundingClientRect();
          // Measure the text itself: the title box stretches to the room even when text overflows.
          const range = document.createRange();
          range.selectNodeContents(room.querySelector(".room-title")!);
          const t = range.getBoundingClientRect();
          return t.left < r.left || t.right > r.right;
        })
        .map((room) => room.textContent),
    );
    expect(overflowing).toEqual([]);
  });
}

test("home shows the date, live room lines and the last expense", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("12");
  await page.getByRole("radio", { name: "רכב" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("חניה בבית");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/");
  await expect(page.getByTestId("home-date")).toHaveText(/^יום .+, \d{1,2} ב/);
  await expect(page.locator(".room-expenses .room-live")).toContainText("החודש");
  await expect(page.locator(".room-inventory .room-live")).toHaveText(/במלאי|להיגמר/);
  await expect(page.getByTestId("last-expense")).toContainText("אחרונה: רכב ₪12 · חניה בבית · היום");
  await expect(page.locator(".room-name")).toHaveCount(0);
  await shot(page, "home-tiles");
  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping(\?.*)?$/);
  await page.goBack();
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses\/new(\?.*)?$/);
});

test("home: the front door swing does not cover room text", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const overlap = await page.evaluate(() => {
    const door = document.querySelector(".front-door")!.getBoundingClientRect();
    // The arc is the 44px square right above the door opening.
    const arc = { left: door.left, right: door.left + 44, top: door.top - 44, bottom: door.top };
    return [...document.querySelectorAll(".room-smart-home > span:not(.door)")].some((el) => {
      const r = el.getBoundingClientRect();
      return r.left < arc.right && r.right > arc.left && r.top < arc.bottom && r.bottom > arc.top;
    });
  });
  expect(overlap).toBe(false);
});

for (const path of ["/expenses", "/inventory", "/projects", "/expenses/new", "/expenses/budgets", "/inventory/shopping"]) {
  test(`back link is at least 44px tall on ${path}`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    const box = await page.locator("a.back").first().boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
}
