import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";
import { checkLayout } from "./layout";

// partner@: other specs use the e2e@ home buttons (receipt), so these switches stay off theirs.
const WHO = "partner@example.com";

async function setShown(page: Page, label: string, shown: boolean) {
  const chip = page.getByTestId("home-actions-form").getByRole("switch", { name: label });
  if ((await chip.getAttribute("aria-checked")) === String(shown)) return;
  await chip.click();
  await expect(chip).toHaveAttribute("aria-checked", String(shown));
  await expect(page.getByTestId("home-actions-status")).toHaveText("נשמר");
}

test("home: the floor plan landmark is Hebrew", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "תוכנית הבית" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Rooms" })).toHaveCount(0);
});

test("home: date, then the floor plan, then the quick buttons two per row; only ניהול at the bottom", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByText("לאיזה חדר נכנסים?")).toHaveCount(0);
  const quick = page.getByTestId("home-quick");
  await page.waitForLoadState("networkidle");
  // Re-read all boxes together until the layout settles (plan/images/fonts can shift it).
  await expect(async () => {
    const add = (await quick.getByRole("link", { name: "+ הוספת הוצאה" }).boundingBox())!;
    const list = (await quick.getByRole("link", { name: "רשימת קניות" }).boundingBox())!;
    const photo = (await page.getByTestId("receipt-button").boundingBox())!;
    const plan = (await page.locator(".plan").boundingBox())!;
    // First row of two side by side, the receipt button alone on the next row.
    expect(Math.abs(add.y - list.y)).toBeLessThan(2);
    expect(photo.y).toBeGreaterThan(add.y + add.height);
    expect(add.y).toBeGreaterThan(plan.y + plan.height);
  }).toPass({ timeout: 10_000 });
  await expect(page.getByTestId("voice-button")).toHaveCount(0);

  const footer = page.locator(".home-footer");
  await expect(footer.getByRole("link", { name: "ניהול" })).toBeVisible();
  for (const gone of ["התראות", "פרטיות", "התנתקות"]) await expect(footer.getByText(gone)).toHaveCount(0);
  await checkLayout(page);
});

test("שלי: each person hides home buttons for themselves", async ({ page }) => {
  await signIn(page, WHO);
  try {
    await page.goto("/me");
    const mine = page.getByTestId("mine");
    await expect(mine.getByRole("heading", { name: "במסך הבית שלי" })).toBeVisible();
    // Two fast taps both count; tapping the row (not only the switch) toggles.
    await mine.getByRole("switch", { name: "רשימת קניות" }).click();
    await mine.getByText("צילום קבלה", { exact: true }).click();
    await expect(mine.getByRole("switch", { name: "רשימת קניות" })).toHaveAttribute("aria-checked", "false");
    await expect(mine.getByRole("switch", { name: "להגיד במקום להקליד" })).toHaveCount(0);
    await expect(mine.getByRole("switch", { name: "צילום קבלה" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("home-actions-status")).toHaveText("נשמר");
    await shot(page, "home-switches");

    await page.goto("/");
    await expect(page.getByRole("link", { name: "+ הוספת הוצאה" })).toBeVisible();
    await expect(page.getByRole("link", { name: "רשימת קניות" })).toHaveCount(0);
    await expect(page.getByTestId("receipt-button")).toHaveCount(0);
    // Still hidden after a reload: it was saved.
    await page.reload();
    await expect(page.getByTestId("receipt-button")).toHaveCount(0);

    // The other person still sees them.
    await signIn(page);
    await page.goto("/");
    await expect(page.getByTestId("home-quick").getByRole("link", { name: "רשימת קניות" })).toBeVisible();
    await expect(page.getByTestId("receipt-button")).toBeVisible();
  } finally {
    await signIn(page, WHO);
    await page.goto("/me");
    for (const label of ["הוספת הוצאה", "רשימת קניות", "צילום קבלה"]) await setShown(page, label, true);
  }
});

test("ניהול holds פרטיות; שלי holds התראות and התנתקות", async ({ page }) => {
  await signIn(page, WHO);
  await page.goto("/settings");
  await expect(page.getByRole("link", { name: "פרטיות" })).toHaveAttribute("href", "/privacy");
  await page.goto("/me");
  await expect(page.getByTestId("mine-notifications").getByRole("link")).toHaveAttribute("href", "/settings/notifications");
  await page.getByRole("button", { name: "התנתקות" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("home at 320px: every room subtitle stays inside its room", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.goto("/");
  // The loading skeleton (aria-busy) also renders a floor plan: wait for the real page.
  await expect(page.locator("main[aria-busy='true']")).toHaveCount(0);
  await expect(page.locator(".room-service")).toBeVisible();
  const outside = await page.locator(".plan .room").evaluateAll((rooms) =>
    rooms.flatMap((room) => {
      const box = room.getBoundingClientRect();
      return [...room.querySelectorAll(".room-hold")]
        .filter((h) => {
          const r = h.getBoundingClientRect();
          return r.left < box.left + 1 || r.right > box.right - 1;
        })
        .map((h) => h.textContent);
    }),
  );
  expect(outside).toEqual([]);
});
