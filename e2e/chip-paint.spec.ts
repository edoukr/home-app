import { expect, test, type Locator } from "@playwright/test";
import { shot, signIn } from "./helpers";

const bg = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor);

test("a picked chip takes the room's paint", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory/new");
  await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מקרר" }).check();
  const chip = page.locator(".chip input:checked + span").first();
  expect(await bg(chip)).toBe(await bg(page.locator(".room-header")));
  await shot(page, "chip-paint-kitchen");

  // The office keeps ochre; the chip there matches its ochre band.
  await page.goto("/expenses/new");
  const exp = page.locator(".chip input:checked + span").first();
  await expect(exp).toBeVisible();
  expect(await bg(exp)).toBe(await bg(page.locator(".room-header")));

  // Service (rose).
  await page.goto("/chores/new");
  const chore = page.locator('.chip-btn[aria-pressed="true"]').first();
  await expect(chore).toBeVisible();
  expect(await bg(chore)).toBe(await bg(page.locator(".room-header")));
});
