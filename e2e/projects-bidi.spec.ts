import { expect, test } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

test("to-buy and cost rows keep the name and the price apart when the name ends in English or digits", async ({ page }) => {
  await signIn(page);
  const name = `בידי ${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();

  const buy = page.getByTestId("list-buy");
  const rows = [
    ["נורות LED", "30", "₪30"],
    ["אריחים 60x60", "3200", "₪3,200"],
  ];
  for (const [text, price] of rows) {
    await buy.getByLabel("פריט לקנייה").fill(text);
    await buy.getByLabel("מחיר", { exact: true }).fill(price);
    await buy.getByRole("button", { name: "הוספה" }).click();
    const row = buy.locator("button.todo-text", { hasText: text });
    await expect(row).toBeVisible();
    await expect(row.locator("bdi")).toHaveText([text, rows.find((r) => r[0] === text)![2]]);
  }

  const costs = page.locator("section", { has: page.getByLabel("תיאור העלות") });
  await page.getByLabel("תיאור העלות").fill("טכנאי מזגן AC");
  await page.getByLabel("סכום (₪)").fill("350");
  await costs.first().getByRole("button", { name: "הוספה" }).click();
  const cost = page.locator("li .todo-text", { hasText: "טכנאי מזגן AC" });
  await expect(cost).toBeVisible();
  await expect(cost.locator("bdi")).toHaveText(["טכנאי מזגן AC", "₪350"]);
  await shot(page, "project-bidi-rows");
});

test("a project name with a long unbroken number wraps in the title and does not scroll the page sideways", async ({ page }) => {
  await signIn(page);
  const name = "בידי 1234567890123456789012345";
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
});
