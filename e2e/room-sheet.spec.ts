import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

// The room band (name + ⋯ settings sheet) and the primary action fixed above the bottom nav.
const ROOMS = [
  { name: "מטבח, מלאי", path: "/inventory", title: "מטבח", sheet: "הגדרות המטבח", action: "+ פריט", row: "מקומות קנייה" },
  { name: "מטבח, ארוחות", path: "/meals", title: "מטבח", sheet: "הגדרות המטבח", action: "+ ארוחה", row: "מקומות קנייה" },
  { name: "משרד", path: "/expenses", title: "משרד", sheet: "הגדרות המשרד", action: "+ הוצאה", row: "רייזאפ" },
  { name: "שירות, פרויקטים", path: "/projects", title: "שירות", sheet: "הגדרות השירות", action: "+ פרויקט", row: "הפסקה במטלות" },
  { name: "שירות, מטלות", path: "/chores/all", title: "שירות", sheet: "הגדרות השירות", action: "+ מטלה", row: "הפסקה במטלות" },
  { name: "שירות, ספר הבית", path: "/house-book", title: "שירות", sheet: "הגדרות השירות", action: "+ פריט", row: "הפסקה במטלות" },
] as const;

async function bottomBox(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  return box!;
}

for (const room of ROOMS) {
  test(`${room.name}: band has only the name and ⋯; the action is fixed at the bottom`, async ({ page }) => {
    await signIn(page);
    await page.goto(room.path);
    const band = page.locator(".room-header");
    await expect(band.getByRole("heading", { name: room.title, level: 1 })).toBeVisible();
    // No subtitle in the band.
    // (The month page keeps its month picker and total in the band: content, not a subtitle.)
    if (room.path === "/expenses") await expect(band.getByTestId("month-summary")).toHaveCount(0);
    else await expect(band.locator("p")).toHaveCount(0);

    // Band is 72px and sits at the top of the page (PRODUCT.md, one layout for every room page).
    const bandBox = (await band.boundingBox())!;
    expect(bandBox.y).toBeLessThanOrEqual(1);
    if (room.path !== "/expenses") expect(Math.round(bandBox.height)).toBe(72);

    const more = page.getByTestId("room-more");
    const box = await more.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);

    // The action is full width, above the bottom nav, and stays there after scrolling.
    const action = page.getByRole("link", { name: room.action, exact: true });
    await expect(action).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const a = await bottomBox(page, "bottom-action");
    const nav = (await page.locator(".bottom-nav").boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(a.width).toBeGreaterThan(viewport.width - 60);
    expect(a.y + a.height).toBeLessThanOrEqual(nav.y + 1);

    // ⋯ opens the sheet; ✕, Esc and a tap outside close it.
    await more.click();
    const sheet = page.getByRole("dialog", { name: room.sheet });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: room.row })).toBeVisible();
    const sb = (await sheet.boundingBox())!;
    expect(sb.height).toBeLessThanOrEqual(viewport.height * 0.82 + 1);
    await sheet.getByRole("button", { name: "סגירה" }).click();
    await expect(sheet).toHaveCount(0);

    await more.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(more).toBeFocused();

    await more.click();
    await page.getByTestId("sheet-backdrop").click({ position: { x: 5, y: 5 } });
    await expect(sheet).toHaveCount(0);
  });
}

test("the sheet keeps focus inside and its rows lead to the settings pages", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await page.getByTestId("room-more").click();
  const sheet = page.getByRole("dialog", { name: "הגדרות המטבח" });
  await expect(sheet.getByRole("heading", { name: "קניות" })).toBeVisible();
  await shot(page, "room-settings-sheet");
  const count = await sheet.locator("a, button").count();
  for (let i = 0; i < count + 2; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
  }
  await sheet.getByRole("link", { name: "מקומות קנייה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores/);
});

test("the smart home band has the same ⋯, and no voice capture anywhere", async ({ page }) => {
  await signIn(page);
  await page.goto("/smart-home");
  await expect(page.getByRole("heading", { name: "בית חכם", level: 1 })).toBeVisible();
  await expect(page.locator(".room-header p")).toHaveCount(0);
  await page.getByTestId("room-more").click();
  await expect(page.getByRole("dialog", { name: "הגדרות הבית החכם" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("voice-button")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByTestId("voice-button")).toHaveCount(0);
  await expect(page.getByText("להגיד במקום להקליד")).toHaveCount(0);
});
