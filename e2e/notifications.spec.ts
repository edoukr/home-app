import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";

test("notifications: each person turns each type on or off for themselves", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await page.getByRole("link", { name: "התראות" }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole("heading", { name: "התראות", level: 1 })).toBeVisible();

  // Four types, all on to begin with. This phone can be turned on from here.
  const types = page.getByTestId("push-types");
  for (const title of ["משהו עומד להיגמר", "תנועות מהבנק לאישור", "חיבור שנפל", "מטלה להיום"]) {
    await expect(types.getByRole("checkbox", { name: new RegExp(title) })).toBeChecked();
  }
  // Headless Chrome has no push service, so the phone itself cannot be turned on here.
  await expect(page.getByTestId("push-device")).toHaveAttribute("data-state", /^(off|blocked)$/);

  // Turn two off: it stays after a reload.
  await types.getByRole("checkbox", { name: /תנועות מהבנק/ }).uncheck();
  await types.getByRole("checkbox", { name: /מטלה להיום/ }).uncheck();
  await expect.poll(async () => {
    await page.reload();
    return types.getByRole("checkbox", { name: /תנועות מהבנק/ }).isChecked();
  }).toBe(false);
  await expect(types.getByRole("checkbox", { name: /מטלה להיום/ })).not.toBeChecked();
  await expect(types.getByRole("checkbox", { name: /משהו עומד להיגמר/ })).toBeChecked();
  await shot(page, "notifications");

  // The other person is not affected.
  await signIn(page);
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("push-types").getByRole("checkbox", { name: /תנועות מהבנק/ })).toBeChecked();

  // Back on for the first person.
  await signIn(page, "partner@example.com");
  await page.goto("/settings/notifications");
  await page.getByTestId("push-types").getByRole("checkbox", { name: /תנועות מהבנק/ }).check();
  await page.getByTestId("push-types").getByRole("checkbox", { name: /מטלה להיום/ }).check();
  await expect.poll(async () => {
    await page.reload();
    return page.getByTestId("push-types").getByRole("checkbox", { name: /מטלה להיום/ }).isChecked();
  }).toBe(true);
});

test("notifications: the service worker is served without a login", async ({ request }) => {
  const res = await request.get("/sw.js", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("javascript");
  expect(await res.text()).toContain("showNotification");
});
