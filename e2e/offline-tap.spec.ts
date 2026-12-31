import { expect, test, type Route } from "@playwright/test";
import { hydrateOnGoto, shot, signIn, uid } from "./helpers";

test.beforeEach(({ page }) => hydrateOnGoto(page));

const offline = (route: Route) => (route.request().method() === "POST" ? route.abort("internetdisconnected") : route.continue());

test("shopping: a tick with no signal keeps the list, says what was lost, and retries", async ({ page }) => {
  await signIn(page);
  const name = `קפה ${uid()}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(name);
  await box.press("Enter");
  const row = page.getByRole("checkbox", { name });
  await expect(row).toBeVisible();

  await page.route("**/inventory/shopping", offline);
  await row.click();

  const toast = page.getByTestId("save-failed");
  await expect(toast).toContainText(`לא נשמר: ${name} · אין חיבור`);
  await expect(page.getByTestId("app-error")).toHaveCount(0);
  await expect(row).toHaveAttribute("aria-checked", "false");
  await shot(page, "offline-tick");

  await page.unroute("**/inventory/shopping", offline);
  await toast.getByRole("button", { name: "שוב" }).click();
  await expect(row).toHaveAttribute("aria-checked", "true");
  await expect(toast).toHaveCount(0);
});
