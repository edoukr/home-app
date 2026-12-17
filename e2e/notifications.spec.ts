import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

const TITLES = ["משהו עומד להיגמר", "תנועות מהבנק לאישור", "חיבור שנפל", "מטלה להיום"];

const box = (page: Page, title: string) =>
  page.getByTestId("push-types").getByRole("switch", { name: new RegExp(title) });

/** Set one switch and wait until the server action that saves it has answered. */
async function setType(page: Page, title: string, on: boolean) {
  if ((await box(page, title).isChecked()) === on) return;
  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await (on ? box(page, title).check() : box(page, title).uncheck());
  await saved;
}

/** Reload until the switch shows the saved value (the store can lag a moment). */
async function expectSaved(page: Page, title: string, on: boolean) {
  await expect
    .poll(async () => {
      await page.reload();
      return box(page, title).isChecked();
    })
    .toBe(on);
}

test("notifications: each person turns each type on or off for themselves", async ({ page }) => {
  await signIn(page, "partner@example.com");
  // The store is shared: start clean even if an earlier try left switches off.
  await page.goto("/settings/notifications");
  for (const title of TITLES) await setType(page, title, true);

  // Each person's own: on their page "שלי", opened from their photo on home.
  await page.goto("/");
  await page.getByTestId("home-me").click();
  await page.getByTestId("mine-notifications").getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole("heading", { name: "התראות", level: 1 })).toBeVisible();

  // Four types, all on to begin with. This phone can be turned on from here.
  for (const title of TITLES) {
    await expect(box(page, title)).toBeChecked();
  }
  // Headless Chrome has no push service, so the phone itself cannot be turned on here.
  await expect(page.getByTestId("push-device")).toHaveAttribute("data-state", /^(off|blocked)$/);

  try {
    // Turn two off: it stays after a reload.
    await setType(page, "תנועות מהבנק", false);
    await setType(page, "מטלה להיום", false);
    await expect(page.getByTestId("push-saved")).toHaveText("נשמר");
    await expect(box(page, "תנועות מהבנק")).toHaveCSS("appearance", "none");
    await expectSaved(page, "תנועות מהבנק", false);
    await expectSaved(page, "מטלה להיום", false);
    await expect(box(page, "משהו עומד להיגמר")).toBeChecked();
    await shot(page, "notifications");

    // The other person is not affected.
    await signIn(page);
    await page.goto("/settings/notifications");
    await expect(box(page, "תנועות מהבנק")).toBeChecked();
  } finally {
    // Back on for the first person, whatever happened above.
    await signIn(page, "partner@example.com");
    await page.goto("/settings/notifications");
    for (const title of TITLES) await setType(page, title, true);
  }
  await expectSaved(page, "מטלה להיום", true);
});

test("notifications: the service worker is served without a login", async ({ request }) => {
  const res = await request.get("/sw.js", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("javascript");
  expect(await res.text()).toContain("showNotification");
});
