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
  // Another open item, so the list is not empty (an empty list always shows the chips).
  const keep = `שמן ${Date.now()}`;
  await box.fill(keep);
  await box.press("Enter");
  await expect(line(page, keep)).toBeVisible();
  await buyIt(page, name);

  const chips = page.getByRole("group", { name: "נקנו לאחרונה" });
  const chip = chips.getByRole("button", { name: `להחזיר לרשימה: ${name}` });
  // Hidden until the add box is touched (#1061), so the list starts right under it.
  await expect(chip).toHaveCount(0);
  await expect(page.getByText("קנינו לאחרונה:")).toHaveCount(0);
  await page.getByRole("textbox", { name: "הוספה לרשימה" }).focus();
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

test("shopping: after undo the item is on the list, so it has no recent chip (#769)", async ({ page }) => {
  await signIn(page);
  const name = `קוטג ${Date.now()}`;
  await page.goto("/inventory/shopping");
  const box = page.getByRole("textbox", { name: "הוספה לרשימה" });
  await box.fill(name);
  await box.press("Enter");
  await line(page, name).click();
  await expect(line(page, name)).toBeChecked();
  await page.locator("section").filter({ has: line(page, name) }).getByRole("button", { name: /סיימנו קניות/ }).click();
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "הקנייה נשמרה" })).toBeVisible();
  await page.getByRole("button", { name: "לא עכשיו" }).click();
  await page.getByRole("button", { name: "ביטול" }).click();
  await expect(line(page, name)).toBeChecked();
  await page.reload();
  await expect(line(page, name)).toBeChecked();
  await expect(page.getByRole("button", { name: `להחזיר לרשימה: ${name}` })).toHaveCount(0);
  // Typing with the chips row on screen: the label must not touch the add box.
  await box.focus();
  await box.fill(name.slice(0, 3));
  await shot(page, "shopping-recent-typing");
  await box.fill("");
  await line(page, name).click();
  await expect(line(page, name)).not.toBeChecked();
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

  // In the cart: typing it again keeps the tick and says so.
  await line(page, name).click();
  await expect(line(page, name)).toBeChecked();
  await box.fill(name);
  await box.press("Enter");
  await expect(status).toHaveText(`${name} כבר בעגלה`);
  await expect(line(page, name)).toBeChecked();
});
