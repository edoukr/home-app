import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pickCategory, signIn, waitHydrated } from "./helpers";

// Pictures for the daily decision deck (.github/workflows/decision-deck.yml).
// Runs only when DECK_SHOTS points at shots.json from `decision-deck.mjs assemble`:
// for each proposal, the page today and the same page with the proposal's mock in place.
// Test data only: the e2e server runs on the in-memory store, never the real DB.
// The normal e2e run skips this file.

type Shot = { issue: number; route: string; target: string; html: string };
const FILE = process.env.DECK_SHOTS;
const OUT = process.env.DECK_SHOTS_OUT ?? "deck-work/shots";

/** A small, ordinary house: what the two of them would really have. */
async function seed(page: Page) {
  for (const [amount, category, note] of [
    ["342.9", "מכולת", "שופרסל"],
    ["120", "אוכל בחוץ", "פיצה"],
    ["89.5", "מכולת", "ירקות"],
  ]) {
    await page.goto("/expenses/new");
    await page.getByLabel("סכום", { exact: true }).fill(amount);
    await page.getByRole("radio", { name: category }).check();
    await page.getByLabel("הערה", { exact: true }).fill(note);
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
  }
  for (const name of ["אורז", "שמן זית", "פסטה", "קפה"]) {
    await page.goto("/inventory/new");
    await page.getByLabel("שם").fill(name);
    await page.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
    await pickCategory(page, "אחר");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/inventory\/new\?added=/);
  }
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill("צביעת חדר השינה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  for (const name of ["זבל לרחוב", "החלפת מצעים"]) {
    await page.goto("/chores/new");
    await page.getByLabel("שם המטלה").fill(name);
    await page.getByRole("button", { name: "ביום קבוע" }).click();
    await page.getByRole("checkbox", { name: "שלישי" }).check();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page).toHaveURL(/\/chores\/all$/);
  }
}

test.skip(!FILE, "only for the decision deck job (DECK_SHOTS)");

test("decision deck pictures", async ({ page }) => {
  const shots = JSON.parse(readFileSync(FILE!, "utf8")) as Shot[];
  test.setTimeout(120_000 + shots.length * 20_000);
  mkdirSync(OUT, { recursive: true });
  await signIn(page);
  await seed(page);

  for (const s of shots) {
    // From home, so the back link reads as it would for a person, and fully loaded.
    await page.goto("/");
    await page.goto(s.route, { waitUntil: "networkidle" });
    await waitHydrated(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(OUT, `${s.issue}-today.png`) });
    // The mock replaces the target's content; scripts were removed when the deck was assembled.
    const placed = await page.evaluate(({ target, html }) => {
      const el = document.querySelector(target);
      if (!el) return false;
      el.innerHTML = html;
      return true;
    }, s);
    if (placed) await page.screenshot({ path: join(OUT, `${s.issue}-mock.png`) });
    else console.log(`#${s.issue}: mock target "${s.target}" not found on ${s.route}`);
  }
});
