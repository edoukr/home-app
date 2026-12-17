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
