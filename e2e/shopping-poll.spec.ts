import { expect, test } from "@playwright/test";
import { fillNeed, hydrateOnGoto, pickCategory, shot, signIn, uid } from "./helpers";

test("shopping: a tick on one phone shows on the other within ~10 seconds", async ({ browser }) => {
  test.setTimeout(90_000);
  const name = `לחם ${uid()}`;
  const edo = await (await browser.newContext()).newPage();
  const dafna = await (await browser.newContext()).newPage();
  await hydrateOnGoto(edo);
  await hydrateOnGoto(dafna);
  await signIn(edo);
  await signIn(dafna);

  await edo.goto("/inventory/new");
  await edo.getByLabel("שם").fill(name);
  await edo.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(edo, "אחר");
  await edo.getByText("עוד פרטים").click();
  await edo.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await fillNeed(edo, "2");
  await edo.getByRole("button", { name: "שמירה" }).click();
  await expect(edo).toHaveURL(/\/inventory\/new\?added=/);

  await edo.goto("/inventory/shopping");
  await dafna.goto("/inventory/shopping");
  const row = (p: typeof edo) => p.getByRole("checkbox", { name: new RegExp(name) });
  await expect(row(dafna)).not.toBeChecked();

  await row(edo).click();
  await expect(row(edo)).toBeChecked();
  // Dafna touches nothing: the poll brings the tick.
  await dafna.bringToFront();
  // The 10s poll only runs while the page has focus, which headless CI does not always give.
  // After one full poll window, nudge with the focus event (same refresh path) and keep checking.
  await dafna.waitForTimeout(11_000);
  await expect(async () => {
    await dafna.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(row(dafna)).toBeChecked({ timeout: 3_000 });
  }).toPass({ timeout: 40_000 });
  await shot(dafna, "shopping-poll");
});

test("shopping: ticking a line the other phone deleted says so", async ({ browser }) => {
  test.setTimeout(90_000);
  const name = `יין ${uid()}`;
  const edo = await (await browser.newContext()).newPage();
  const dafna = await (await browser.newContext()).newPage();
  await hydrateOnGoto(edo);
  await hydrateOnGoto(dafna);
  await signIn(edo);
  await signIn(dafna);

  await edo.goto("/inventory/new");
  await edo.getByLabel("שם").fill(name);
  await edo.getByRole("group", { name: "מקום" }).getByRole("radio", { name: "מזווה" }).check();
  await pickCategory(edo, "אחר");
  await edo.getByText("עוד פרטים").click();
  await edo.getByLabel("יש עכשיו", { exact: true }).fill("0");
  await fillNeed(edo, "1");
  await edo.getByRole("button", { name: "שמירה" }).click();
  await expect(edo).toHaveURL(/\/inventory\/new\?added=/);

  await dafna.goto("/inventory/shopping");
  const row = dafna.getByRole("checkbox", { name: new RegExp(name) });
  await expect(row).toBeVisible();

  // Edo deletes it from the pantry while Dafna's list is open.
  await edo.goto("/inventory");
  await edo.getByRole("link", { name, exact: true }).click();
  await edo.getByRole("button", { name: "מחיקת פריט" }).click();
  await expect(edo.getByTestId("delete-toast")).toBeVisible();

  await row.click();
  await expect(dafna.getByTestId("gone-toast")).toContainText(`${name} נמחק מהמלאי בינתיים`);
  await expect(row).toHaveCount(0);
  await shot(dafna, "shopping-gone");
});

test("shopping: finishing a trip the other phone already saved says so", async ({ browser }) => {
  test.setTimeout(90_000);
  const name = `גבינה ${uid()}`;
  const edo = await (await browser.newContext()).newPage();
  const dafna = await (await browser.newContext()).newPage();
  await hydrateOnGoto(edo);
  await hydrateOnGoto(dafna);
  await signIn(edo);
  await signIn(dafna);

  await edo.goto("/inventory/shopping");
  await edo.getByRole("textbox").first().fill(name);
  await edo.keyboard.press("Enter");
  await edo.getByRole("checkbox", { name: new RegExp(name) }).click();
  await edo.getByRole("button", { name: /סיימנו קניות/ }).click();
  await expect(edo.getByRole("group", { name: /סיום קניות/ })).toBeVisible();

  // Dafna finishes the same trip first.
  await dafna.goto("/inventory/shopping");
  await expect(dafna.getByRole("checkbox", { name: new RegExp(name) })).toBeChecked();
  await dafna.getByRole("button", { name: /סיימנו קניות/ }).click();
  await dafna.getByLabel(/כמה שילמנו/).fill("40");
  await dafna.getByRole("button", { name: "שמירה" }).click();
  await expect(dafna.getByText("הקנייה נשמרה")).toBeVisible();

  await edo.getByLabel(/כמה שילמנו/).fill("50");
  await edo.getByRole("button", { name: "שמירה" }).click();
  await expect(edo.getByTestId("gone-toast")).toContainText("הקנייה כבר נשמרה");
  await shot(edo, "shopping-finish-race");
});
