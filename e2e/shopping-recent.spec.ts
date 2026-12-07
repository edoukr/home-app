import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

const line = (page: import("@playwright/test").Page, name: string) => page.getByRole("checkbox", { name });

async function buyIt(page: import("@playwright/test").Page, name: string) {
  await line(page, name).click();
  await expect(line(page, name)).toBeChecked();
  await page.getByRole("button", { name: /סיימנו קניות/ }).first().click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
  await page.getByRole("button", { name: "לא עכשיו" }).click();
  await expect(line(page, name)).toHaveCount(0);
}

test("shopping: recently bought chips put an item back in one tap", async ({ page }) => {
  await signIn(page);
  const name = `גבינה ${Date.now()}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(name);
  await box.press("Enter");
  await expect(line(page, name)).toBeVisible();
  await buyIt(page, name);

  const chips = page.getByRole("group", { name: "נקנו לאחרונה" });
  const chip = chips.getByRole("button", { name: `להחזיר לרשימה: ${name}` });
  await expect(chip).toBeVisible();
  await expect(page.getByText("קנינו לאחרונה:")).toBeVisible();
  await shot(page, "shopping-recent-chips");
  await chip.click();
  await expect(line(page, name)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: `נוסף: ${name}` })).toBeVisible();
  // It is on the list now, so the chip is gone.
  await expect(chip).toHaveCount(0);
  await buyIt(page, name);
});

test("shopping: the add box says what happened", async ({ page }) => {
  await signIn(page);
  const name = `חלב ${Date.now()}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  const status = page.getByRole("search").getByRole("status");
  await box.fill(name);
  await box.press("Enter");
  await expect(status).toHaveText(`נוסף: ${name} · בלי חנות`);
  await expect(line(page, name)).toHaveCount(1);
  await shot(page, "shopping-add-status");

  await box.fill(name);
  await box.press("Enter");
  await expect(status).toHaveText(`${name} כבר ברשימה`);
  await expect(line(page, name)).toHaveCount(1);

  // The message goes away by itself.
  await expect(status).toHaveCount(0, { timeout: 6000 });
});
