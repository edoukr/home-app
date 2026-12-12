import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/** As if the app was updated while the page was open: its Server Actions are unknown to the server. */
async function oldPage(page: Page) {
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (route.request().method() === "POST" && headers["next-action"]) {
      await route.continue({ headers: { ...headers, "next-action": "00".repeat(21) } });
    } else {
      await route.continue();
    }
  });
}

test("smart home: a tap from a page older than the server reloads it and says the app was updated", async ({ page }) => {
  await signIn(page);
  await page.goto("/smart-home");
  await page.getByTestId("room-row").filter({ hasText: /^סלון/ }).click();
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  await expect(inner).toBeVisible();
  await oldPage(page);
  await inner.click();
  await expect(page.getByTestId("new-version")).toHaveText("האפליקציה עודכנה. נסו שוב.");
  // Not blamed on the house.
  await expect(page.getByTestId("ha-error")).toHaveCount(0);
  await page.unroute("**/*");
  await expect(page.getByTestId("new-version")).toHaveCount(0, { timeout: 6000 });
});

test("a form from an older page reloads instead of showing an error", async ({ page }) => {
  await signIn(page);
  await page.goto("/chores/all");
  const circle = page.getByRole("button", { name: /^סימון כבוצע:/ }).first();
  await expect(circle).toBeVisible();
  await oldPage(page);
  await circle.click();
  await expect(page.getByTestId("new-version")).toBeVisible();
  await expect(page.getByTestId("app-error")).toHaveCount(0);
});
