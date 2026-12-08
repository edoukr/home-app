import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";
import { checkLayout } from "./layout";

// partner@: other specs use the e2e@ home buttons (voice, receipt), so these switches stay off theirs.
const WHO = "partner@example.com";

async function setShown(page: Page, label: string, shown: boolean) {
  const chip = page.getByTestId("home-actions-form").getByRole("button", { name: label });
  if ((await chip.getAttribute("aria-pressed")) !== String(shown)) await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", String(shown));
  await expect(page.getByTestId("home-actions-status")).not.toHaveText("שומר…");
}

test("home: date, then the floor plan, then the quick buttons two per row; only ניהול at the bottom", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByText("לאיזה חדר נכנסים?")).toHaveCount(0);
  const quick = page.getByTestId("home-quick");
  const add = (await quick.getByRole("link", { name: "+ הוספת הוצאה" }).boundingBox())!;
  const list = (await quick.getByRole("link", { name: "רשימת קניות" }).boundingBox())!;
  const say = (await page.getByTestId("voice-button").boundingBox())!;
  const photo = (await page.getByTestId("receipt-button").boundingBox())!;
  // Two rows of two: same line, side by side.
  expect(Math.abs(add.y - list.y)).toBeLessThan(2);
  expect(Math.abs(say.y - photo.y)).toBeLessThan(2);
  expect(say.y).toBeGreaterThan(add.y + add.height);
  const plan = (await page.locator(".plan").boundingBox())!;
  expect(add.y).toBeGreaterThan(plan.y + plan.height);

  const footer = page.locator(".home-footer");
  await expect(footer.getByRole("link", { name: "ניהול" })).toBeVisible();
  for (const gone of ["התראות", "פרטיות", "התנתקות"]) await expect(footer.getByText(gone)).toHaveCount(0);
  await checkLayout(page);
});

test("ניהול → שלי: each person hides home buttons for themselves", async ({ page }) => {
  await signIn(page, WHO);
  try {
    await page.goto("/settings");
    const mine = page.getByTestId("mine");
    await expect(mine.getByRole("heading", { name: "שלי" })).toBeVisible();
    // Two fast taps both count.
    await mine.getByRole("button", { name: "להגיד במקום להקליד" }).click();
    await mine.getByRole("button", { name: "צילום קבלה" }).click();
    await expect(mine.getByRole("button", { name: "להגיד במקום להקליד" })).toHaveAttribute("aria-pressed", "false");
    await expect(mine.getByRole("button", { name: "צילום קבלה" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("home-actions-status")).toHaveText("נשמר");

    await page.goto("/");
    await expect(page.getByRole("link", { name: "+ הוספת הוצאה" })).toBeVisible();
    await expect(page.getByTestId("voice-button")).toHaveCount(0);
    await expect(page.getByTestId("receipt-button")).toHaveCount(0);
    // Still hidden after a reload: it was saved.
    await page.reload();
    await expect(page.getByTestId("voice-button")).toHaveCount(0);
    // The "say it" shortcut still opens the mic.
    await page.goto("/?mic=1");
    await expect(page.getByTestId("voice-button")).toBeVisible();

    // The other person still sees them.
    await signIn(page);
    await page.goto("/");
    await expect(page.getByTestId("voice-button")).toBeVisible();
    await expect(page.getByTestId("receipt-button")).toBeVisible();
  } finally {
    await signIn(page, WHO);
    await page.goto("/settings");
    for (const label of ["הוספת הוצאה", "רשימת קניות", "להגיד במקום להקליד", "צילום קבלה"]) await setShown(page, label, true);
  }
});

test("ניהול holds התראות, פרטיות and התנתקות", async ({ page }) => {
  await signIn(page, WHO);
  await page.goto("/settings");
  await expect(page.getByTestId("mine-notifications").getByRole("link")).toHaveAttribute("href", "/settings/notifications");
  await expect(page.getByRole("link", { name: "פרטיות" })).toHaveAttribute("href", "/privacy");
  await page.getByRole("button", { name: "התנתקות" }).click();
  await expect(page).toHaveURL(/\/login/);
});
