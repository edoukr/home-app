import { expect, test } from "@playwright/test";
import { shot, signIn, uid, waitHydrated } from "./helpers";

test("an expense saved with no signal keeps the form and says so", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await waitHydrated(page);
  const note = uid();
  await page.getByLabel("סכום (₪)").fill("412.80");
  await page.getByRole("radio", { name: "בית" }).check();
  await page.getByLabel(/הערה/).fill(note);
  await context.setOffline(true);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("save-failure")).toHaveText("לא נשמר · אין חיבור");
  await expect(page.getByText("משהו השתבש")).toHaveCount(0);
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("412.80");
  await expect(page.getByLabel(/הערה/)).toHaveValue(note);
  await expect(page.getByRole("radio", { name: "בית" })).toBeChecked();
  await shot(page, "expense-offline");
  // Signal is back: the same form saves.
  await context.setOffline(false);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses(\?|$)/);
});

test("an expense saved after the session ended keeps the form and offers to sign in", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/expenses/new");
  await waitHydrated(page);
  await page.getByLabel("סכום (₪)").fill("99");
  await context.clearCookies();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("save-failure")).toContainText("צריך להתחבר מחדש");
  await expect(page.getByLabel("סכום (₪)")).toHaveValue("99");
  await expect(page.getByRole("link", { name: /להתחבר/ })).toHaveAttribute("href", /^\/login\?next=%2Fexpenses%2Fnew/);
});

test("budgets saved with no signal keep what was typed", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/expenses/budgets");
  await waitHydrated(page);
  await page.getByLabel("מכולת").fill("2500");
  await page.getByLabel("רכב").fill("800");
  await context.setOffline(true);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("save-failure")).toHaveText("לא נשמר · אין חיבור");
  await expect(page.getByLabel("מכולת")).toHaveValue("2500");
  await expect(page.getByLabel("רכב")).toHaveValue("800");
});
