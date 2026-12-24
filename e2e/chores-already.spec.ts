import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("chores: a chore the partner already did says so, and has no undo", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/chores/all");
  const name = "זבל ומחזור";
  const circle = page.getByRole("button", { name: `סימון כבוצע: ${name}` });
  if ((await circle.getAttribute("aria-pressed")) === "true") {
    const reset = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
    await circle.click();
    await reset;
    await page.reload();
  }
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  // The partner ticks it from another phone while this page is stale.
  const other = await browser.newContext({ baseURL: "http://localhost:3100" });
  const p2 = await other.newPage();
  await signIn(p2, "partner@example.com");
  await p2.goto("/chores/all");
  const circle2 = p2.getByRole("button", { name: `סימון כבוצע: ${name}` });
  await circle2.click();
  await expect(circle2).toHaveAttribute("aria-pressed", "true");
  await circle.click();
  const toast = page.getByRole("status");
  await expect(toast).toContainText("כבר סומן היום");
  await expect(toast.getByRole("button", { name: "בטל" })).toHaveCount(0);
  await shot(page, "chores-already-done");
  // Unticking while the toast is still up works like after it closes: the house record changes too.
  const untick = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
  await circle.click();
  await untick;
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(circle).toHaveAttribute("aria-pressed", "false");
  await other.close();
});

test("chores: a fast double tap counts once, and the toast matches the card", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/all");
  const circle = page.getByRole("button", { name: "סימון כבוצע: זבל ומחזור" });
  const settle = () => page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/chores/all"));
  if ((await circle.getAttribute("aria-pressed")) === "true") {
    const reset = settle();
    await circle.click();
    await reset;
    await page.reload();
  }
  await circle.dblclick();
  await expect(circle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toContainText("✓");
  await page.reload();
  await expect(circle).toHaveAttribute("aria-pressed", "true");
  const back = settle();
  await circle.click();
  await back;
  await page.reload();
  await expect(circle).toHaveAttribute("aria-pressed", "false");
});
