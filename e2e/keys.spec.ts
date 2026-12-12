import { expect, test, type Locator } from "@playwright/test";
import { pickCategory, shot, signIn, uid } from "./helpers";

const edge = (l: Locator) => l.evaluate((e) => getComputedStyle(e).borderBottomWidth);
const shift = (l: Locator) => l.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42);

test.use({ reducedMotion: "reduce" });

test("buttons stand on a key edge and sink onto it when pressed, without moving the page", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  const save = page.getByRole("button", { name: "שמירה" });
  await expect(save).toBeVisible();
  expect(await edge(save)).toBe("4px");
  expect(await shift(save)).toBe(0);
  // Hover first: it scrolls the button into view, so measure after it.
  await save.hover();
  const before = (await save.boundingBox())!;
  const below = page.locator("main > *").last();
  const belowTop = (await below.boundingBox())!.y;

  await page.mouse.down();
  expect(await edge(save)).toBe("2px");
  expect(await shift(save)).toBe(2);
  // Same height: nothing under it moves.
  expect((await save.boundingBox())!.height).toBe(before.height);
  expect((await below.boundingBox())!.y).toBe(belowTop);
  await page.mouse.move(0, 0);
  await page.mouse.up();

  // Category chips: the chosen one is down, the rest stand up.
  const chips = page.getByRole("group", { name: "קטגוריה" }).locator(".chip");
  const chosen = chips.filter({ has: page.locator("input:checked") }).locator("span");
  const other = chips.filter({ has: page.locator("input:not(:checked)") }).first().locator("span");
  expect(await edge(chosen)).toBe("2px");
  expect(await edge(other)).toBe("4px");
  await shot(page, "keys-new-expense");
});

test("the chosen room tab stays down, the others stand up", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  const tabs = page.getByRole("group", { name: "משרד" });
  const chosen = tabs.getByRole("button", { name: "החודש" });
  const other = tabs.getByRole("button", { name: "מגמות" });
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  expect(await edge(chosen)).toBe("2px");
  expect(await shift(chosen)).toBe(2);
  expect(await edge(other)).toBe("4px");
  expect(await shift(other)).toBe(0);
  await shot(page, "keys-office-tabs");
});

test("inventory chips and cart buttons are keys too", async ({ page }) => {
  await signIn(page);
  const name = `אורז ${uid()}`;
  await page.goto("/inventory/new");
  await page.getByLabel("שם").fill(name);
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(page, "אחר");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  await page.goto("/inventory");
  const row = page.locator(".inv-item").filter({ hasText: name });
  await expect(row).toBeVisible();
  for (const key of await row.locator(".inv-chip, .cart-btn").all()) {
    const pressed = (await key.getAttribute("aria-pressed")) === "true";
    expect(await edge(key)).toBe(pressed ? "2px" : "4px");
  }
  await row.scrollIntoViewIfNeeded();
  await shot(page, "keys-inventory");
});

test("home quick buttons are keys, the outlined ones too", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const quick = page.getByTestId("home-quick");
  await expect(quick).toBeVisible();
  for (const b of await quick.locator(".button").all()) expect(await edge(b)).toBe("4px");
});
