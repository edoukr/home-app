import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("smart home has no to-do list; it is its own room page", async ({ page }) => {
  await signIn(page);
  await page.goto("/smart-home");
  await expect(page.getByRole("heading", { name: "בית חכם", level: 1 })).toBeVisible();
  await expect(page.getByLabel("משימה חדשה")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "משימות" })).toHaveCount(0);
});

test("expenses has no to-do list", async ({ page }) => {
  await signIn(page);
  await page.goto("/expenses");
  await expect(page.getByLabel("משימה חדשה")).toHaveCount(0);
});
