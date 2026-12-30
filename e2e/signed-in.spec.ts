import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("signed-in user sees the floor plan", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "היי Test" })).toBeVisible();
  await expect(page.locator(".plan").getByRole("link", { name: /משרד/ })).toBeVisible();
});

test("floor plan at 320px: no line of a room card ends with the dot", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const ends = await page.locator(".room-holds").evaluateAll((els) =>
    els.flatMap((el) => {
      const words = [...el.querySelectorAll(".room-hold")] as HTMLElement[];
      // A word whose next word starts on a lower line ends a line: it must not end with a dot.
      return words.flatMap((w, i) => {
        const next = words[i + 1];
        const wrapped = next && next.getBoundingClientRect().top > w.getBoundingClientRect().top + 2;
        return wrapped && (w.textContent ?? "").trim().endsWith("·") ? [w.textContent] : [];
      });
    }),
  );
  expect(ends).toEqual([]);
  // The dot leads the next word, so a wrapped line starts with it instead.
  await expect(page.locator(".room-holds .room-hold").nth(1)).toHaveText(/^· /);
});

test("floor plan: 4 rooms named like rooms, each with its door", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const rooms = [
    ["משרד", "/expenses", "הוצאות · תקציב · חשבונות"],
    ["מטבח", "/inventory", "מלאי · קניות · ארוחות"],
    ["שירות", "/chores", "מטלות · פרויקטים · ספר הבית"],
    ["בית חכם", "/smart-home", "מכשירים · תרחישים"],
  ] as const;
  await expect(page.locator(".plan .room-title")).toHaveText(["משרד", "מטבח", "שירות", "בית חכם"]);
  await expect(page.locator(".room-smart-home .room-live")).toHaveText(/^(הכול כבוי|מכשיר אחד פועל|\d+ מכשירים פועלים)$/);
  await expect(page.locator(".plan a.room")).toHaveCount(4);
  for (const [title, href, holds] of rooms) {
    const room = page.locator(".plan a.room", { has: page.locator(".room-title", { hasText: title }) });
    await expect(room).toHaveAttribute("href", href);
    await expect(room.locator(".room-holds")).toHaveText(holds);
    // שירות shows no line while it has cards (no done counts, #960).
    if (title !== "שירות") await expect(room.locator(".room-live")).not.toBeEmpty();
  }
  await expect(page.locator(".plan a[href='/chores']")).not.toContainText("מתוך");
  await expect(page.getByTestId("chore-home")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "+ הוספת הוצאה" })).toBeVisible();
  await expect(page.getByRole("link", { name: "רשימת קניות" })).toBeVisible();
  for (const name of ["+ הוספת הוצאה", "רשימת קניות"]) {
    await expect(page.getByRole("link", { name })).toHaveCSS("text-decoration-line", "none");
  }
  await shot(page, "floor-plan");

  // Each door opens a room with the room name as h1; the kitchen has its tabs.
  for (const [title, href] of rooms) {
    await page.goto(href);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  }
  await page.goto("/inventory");
  await expect(page.getByRole("button", { name: "מלאי", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "קניות", exact: true })).toHaveAttribute("aria-pressed", "false");
  const tab = await page.getByRole("button", { name: "קניות", exact: true }).boundingBox();
  expect(tab!.height).toBeGreaterThanOrEqual(48);
});

test("signed-in user can open a room", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.locator(".plan").getByRole("link", { name: /משרד/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByRole("heading", { name: "משרד", level: 1 })).toBeVisible();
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

test("home: the last expense without a note shows category and day, no payer name (#957)", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("84.5");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/");
  const last = page.getByTestId("last-expense");
  await expect(last).toHaveText("אחרונה: מכולת ₪84.50 · היום");
  await shot(page, "home-last-expense");
});

test("home: a note ending in English or digits still comes before the amount (#1479)", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("13");
  await page.getByLabel("הערה (לא חובה)").fill("edge comma");
  await page.getByRole("radio", { name: "מכולת" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/");
  const last = page.getByTestId("last-expense");
  await expect(last).toContainText("edge comma");
  const note = await last.locator("bdi", { hasText: "edge comma" }).boundingBox();
  const amount = await last.locator("bdi", { hasText: "₪13" }).boundingBox();
  // Right to left: the note is further right than the amount.
  expect(note!.x).toBeGreaterThan(amount!.x);
  await shot(page, "home-last-english-note");
});

test("home shows the date, live room lines and the last expense", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("12");
  await page.getByRole("radio", { name: "רכב" }).check();
  await page.getByLabel("הערה (לא חובה)").fill("חניה בבית");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/");
  await expect(page.getByTestId("home-greeting")).toBeVisible();
  await expect(page.getByTestId("home-date")).toHaveCount(0);
  await expect(page.locator(".room-work .room-live")).toContainText("החודש");
  await expect(page.locator(".room-kitchen .room-live")).toHaveText(/במלאי|להיגמר|חסר/);
  await expect(page.getByTestId("last-expense")).toContainText("אחרונה: חניה בבית ₪12 · רכב · היום");
  await expect(page.locator(".room-name")).toHaveCount(0);
  await shot(page, "home-tiles");
  await page.getByRole("link", { name: "רשימת קניות" }).click();
  await expect(page).toHaveURL(/\/inventory\/shopping(\?.*)?$/);
  await page.goBack();
  await page.getByRole("link", { name: "+ הוספת הוצאה" }).click();
  await expect(page).toHaveURL(/\/expenses\/new(\?.*)?$/);
});

test("home: a very long last expense note does not scroll the page sideways", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("1234.5");
  await page.getByRole("radio", { name: "בילויים" }).check();
  await page.getByLabel("הערה (לא חובה)").fill(`מסעדה ${"א".repeat(300)}`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.goto("/");
  await expect(page.getByTestId("last-expense")).toContainText("אחרונה: מסעדה");
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
});

test("home: the front door swing does not cover room text", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const overlap = await page.evaluate(() => {
    const door = document.querySelector(".front-door")!.getBoundingClientRect();
    // The arc is the 44px square right above the door opening.
    const arc = { left: door.left, right: door.left + 44, top: door.top - 44, bottom: door.top };
    return [...document.querySelectorAll(".room-service> span:not(.door)")].some((el) => {
      const r = el.getBoundingClientRect();
      return r.left < arc.right && r.right > arc.left && r.top < arc.bottom && r.bottom > arc.top;
    });
  });
  expect(overlap).toBe(false);
});

for (const path of ["/projects/new", "/expenses/new", "/expenses/budgets"]) {
  test(`back link is at least 44px tall on ${path}`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    const back = page.locator("a.back").first();
    // boundingBox() does not wait: on a slow first load it is null.
    await expect(back).toBeVisible();
    const box = await back.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
}
