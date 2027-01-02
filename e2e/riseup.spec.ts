import { expect, test } from "@playwright/test";
import { clearInbox, shot, signIn, uid } from "./helpers";

const FAKE = "http://localhost:3101";

test("RiseUp: sync, approve one, ignore one, approve the rest, status", async ({ page }, testInfo) => {
  const year = 2019 + testInfo.retry;
  const shopName = `סופר שכונתי ${uid()}`;
  await signIn(page);
  // Other specs (and a retry) leave unapproved bank rows in the shared inbox: clear it first.
  await clearInbox(page);
  await page.request.post(`${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}`);
  await page.request.post(`${FAKE}/__expired?on=0`);

  // A hand-written expense of the same amount near the bank one: "already written" hint.
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("50");
  await page.getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("תאריך", { exact: true }).fill(`${year}-02-11`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  // RiseUp page (from "שלי": the house's token is mine): update now.
  await page.goto("/me");
  await page.getByTestId("conn-riseup").getByRole("link", { name: /^רייזאפ/ }).click();
  await expect(page).toHaveURL(/\/settings\/riseup$/);
  await expect(page.getByTestId("riseup-status")).toContainText(/עוד לא עודכן|הטוקן תקין/);
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  // New ones link straight to the approvals; back returns here.
  const added = page.getByRole("status").getByRole("link", { name: /^נוספו \d+ תנועות — לאישור ←$/ });
  await expect(added).toBeVisible();
  await expect(added).toHaveAttribute("href", "/expenses/inbox?from=%2Fsettings%2Friseup");
  await added.click();
  await expect(page).toHaveURL(/\/expenses\/inbox\?from=/);
  const mine = page.getByTestId("inbox").getByRole("listitem").filter({ hasText: new RegExp(`${shopName}|מסעדה|קפה`) });
  await expect(mine).toHaveCount(3);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/riseup$/);
  await expect(page.getByTestId("riseup-status")).toContainText("הטוקן תקין");
  await expect(page.getByTestId("riseup-status")).toContainText("עודכן היום");

  // Both people see the strip: on home and on the expenses page.
  await page.goto("/");
  await expect(page.getByTestId("home-inbox-strip")).toBeVisible();
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await expect(page.getByTestId("home-inbox-strip")).toBeVisible();
  await page.goto("/expenses");
  await expect(page.getByTestId("inbox-strip")).toBeVisible();
  await signIn(page);

  // The strip on the expenses page leads to the inbox.
  await page.goto("/expenses");
  await page.getByTestId("inbox-strip").click();
  await expect(page).toHaveURL(/\/expenses\/inbox$/);
  // Only this spec's rows (unique shop name + the two from the fake server): other specs may add rows.
  const rows = page.getByTestId("inbox").getByRole("listitem").filter({ hasText: new RegExp(`${shopName}|מסעדה|קפה`) });
  await expect(rows).toHaveCount(3);
  const shop = rows.filter({ hasText: shopName });
  const food = rows.filter({ hasText: "מסעדה" });
  const coffee = rows.filter({ hasText: "קפה" });
  await expect(shop).toContainText("₪77.77");

  // 320px: the name is on one line above the controls and rows stay short.
  await page.setViewportSize({ width: 320, height: 640 });
  const name = shop.locator(".inbox-business");
  const nameBox = (await name.boundingBox())!;
  const rowBox = (await shop.boundingBox())!;
  expect(nameBox.height).toBeLessThan(30);
  expect(nameBox.width).toBeGreaterThan(150);
  // With "התעלם" in plain sight (#1148) the chips and the two buttons may take two lines at 320px.
  expect(rowBox.height).toBeLessThan(170);
  await shot(page, "inbox-320");
  await page.setViewportSize({ width: 412, height: 800 });
  await expect(page.getByTestId("inbox").getByRole("heading", { name: `10/02/${year}` })).toBeVisible();
  await expect(shop.getByLabel(/קטגוריה/)).toHaveValue("מכולת");
  await expect(food.getByLabel(/קטגוריה/)).toHaveValue("אוכל בחוץ");
  // Bank text is shown as text, never as HTML.
  await expect(food).toContainText("<b>x</b>");
  await expect(food.locator("b")).toHaveCount(0);
  await expect(coffee).toContainText("תשלום 2/6");
  await expect(coffee).toContainText("כנראה כבר נרשם");
  await expect(shop).not.toContainText("כנראה כבר נרשם");

  await shot(page, "inbox");

  // Approve one with another category, ignore one.
  await shop.getByLabel(/קטגוריה/).selectOption("בית");
  // Who paid: the approver by default, switchable before אישור.
  await expect(shop.getByLabel(/מי שילם/)).toHaveValue("e2e@example.com");
  await shop.getByLabel(/מי שילם/).selectOption({ label: "Partner" });
  await shop.getByRole("button", { name: /אישור/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId("flash-toast")).toHaveText("נוספה הוצאה אחת");
  // The one primary action is at the bottom, with no other button above the list.
  const bar = page.getByTestId("inbox-actions");
  expect((await bar.boundingBox())!.y).toBeGreaterThan((await rows.first().boundingBox())!.y);
  // The same card now defaults to the last payer chosen for it.
  await expect(rows.filter({ hasText: "קפה" }).getByLabel(/מי שילם/)).toHaveValue("partner@example.com");
  // "התעלם" is in plain sight on the row, next to "אישור": no ⋯ menu (#1148).
  await expect(page.getByTestId("inbox").getByText("⋯")).toHaveCount(0);
  const ignore = food.getByRole("button", { name: /התעלם/ });
  await expect(ignore).toBeVisible();
  await ignore.click();
  await expect(rows).toHaveCount(1);
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toContainText(/^התעלמנו מ.+ · ₪/);
  await shot(page, "inbox-ignored");
  // Undo puts it back in the inbox; then ignore it again.
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(rows).toHaveCount(2);
  await food.getByRole("button", { name: /התעלם/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(toast).toContainText(/^התעלמנו מ/);

  // Only "כנראה כבר נרשם" is left: no approve-all button; a person approves it on its row.
  await expect(page.getByRole("button", { name: /אישור הכול/ })).toHaveCount(0);
  await coffee.getByRole("button", { name: /^אישור/ }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId("flash-toast")).toHaveText("נוספה הוצאה אחת");
  await page.goto("/expenses/inbox");
  await expect(page.getByText("אין מה לאשר")).toBeVisible();

  // 50 (by hand) + 77.77 + 50 (approved). The ignored one is not counted.
  await page.goto(`/expenses?month=${year}-02`);
  await expect(page.getByTestId("month-total")).toHaveText("₪177.77");
  // Only that the row is there: its text shows the overage instead when another spec set a בית budget.
  await expect(page.locator(".cat-bars li", { hasText: "בית" })).toBeVisible();
  await expect(page.locator(".expense-row", { hasText: shopName })).toContainText("· Partner");
  await expect(page.getByText("מסעדה")).toHaveCount(0);
  await page.goto("/expenses");
  await expect(page.getByTestId("inbox-strip")).toHaveCount(0);

  // A second sync does not bring them back or change what was decided.
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("אין תנועות חדשות");

  // Expired token.
  await page.request.post(`${FAKE}/__expired?on=1`);
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("הסנכרון לא עבד");
  await expect(page.getByTestId("riseup-status")).toHaveAttribute("data-expired", "true");
  // A failed try is not an update: it says so once, with the last good time kept apart.
  await expect(page.getByTestId("riseup-status")).toContainText("הטוקן פג · ניסיון אחרון היום");
  await expect(page.getByTestId("riseup-status")).not.toContainText("עודכן");
  await expect(page.getByTestId("riseup-last-ok")).toContainText("עדכון אחרון שהצליח: היום");
  await page.request.post(`${FAKE}/__expired?on=0`);
});

test("RiseUp: the sync route needs a login or the scheduler token", async ({ page, request }) => {
  const anonymous = await request.post("/api/riseup/sync");
  expect(anonymous.status()).toBe(401);
  const fake = await request.post("/api/riseup/sync", { headers: { authorization: "Bearer not-a-google-token" } });
  expect(fake.status()).toBe(401);

  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=2018`);
  const res = await page.request.post("/api/riseup/sync");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true, fetched: 10, added: 3, updated: 0 });
});

test("RiseUp settings: the owner is one of the people", async ({ page }) => {
  await signIn(page, "partner@example.com");
  await signIn(page);
  await page.goto("/settings/riseup");
  const picker = page.getByRole("group", { name: "של מי החשבון ברייזאפ" });
  // The first person is the default owner. No save button: a tap saves.
  await expect(picker.getByRole("button")).toHaveCount(2);
  await expect(picker.getByRole("button", { name: "Test" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "שמירה" })).toHaveCount(0);
  await picker.getByRole("button", { name: "Partner" }).click();
  await expect(page.getByTestId("riseup-account").getByRole("status")).toHaveText("נשמר");
  await page.reload();
  await expect(picker.getByRole("button", { name: "Partner" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "riseup-owner");

  // The next update is logged for the new owner.
  await page.request.post(`${FAKE}/__reset?year=2016`);
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();
  await page.goto("/settings/syncs");
  await expect(page.getByTestId("card-riseup-Partner")).toContainText("רייזאפ · Partner");

  // Back to the first person.
  await page.goto("/settings/riseup");
  await picker.getByRole("button", { name: "Test" }).click();
  await expect(page.getByTestId("riseup-account").getByRole("status")).toHaveText("נשמר");
});

test("People: my display name, set in שלי, shows on home and in sync history", async ({ page }) => {
  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=2015`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();

  // Each person names only themselves: one name field, on their own page.
  await page.goto("/me");
  const mine = page.getByTestId("me-name-form");
  await expect(mine.getByLabel("שם באפליקציה")).toHaveCount(1);
  await mine.getByLabel("שם באפליקציה").fill("a@b.com");
  await mine.getByRole("button", { name: "שמירת שם" }).click();
  await expect(mine.locator(".field-error")).toHaveText("בלי @");
  await mine.getByLabel("שם באפליקציה").fill("   ");
  await mine.getByRole("button", { name: "שמירת שם" }).click();
  await expect(mine.locator(".field-error")).toHaveText("צריך שם");
  await mine.getByLabel("שם באפליקציה").fill("עידו");
  await mine.getByRole("button", { name: "שמירת שם" }).click();
  await expect(mine.getByRole("status")).toHaveText("נשמר");

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("היי עידו");
  await page.goto("/me");
  await expect(page.getByTestId("me-name")).toHaveText("עידו");
  await shot(page, "people-names");
  await page.goto("/settings/syncs");
  await expect(page.getByTestId("card-riseup-עידו")).toContainText("רייזאפ · עידו");
  await expect(page.getByTestId("sync-list")).not.toContainText("· —");

  // The other person's page has their own name, not mine.
  await signIn(page, "partner@example.com");
  await page.goto("/me");
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByTestId("me-name")).not.toHaveText("עידו");
  await expect(page.getByTestId("me-email")).toHaveText("partner@example.com");
  await signIn(page);

  // Back to the Google name, so other tests see "Test".
  await page.goto("/me");
  await mine.getByLabel("שם באפליקציה").fill("Test");
  await mine.getByRole("button", { name: "שמירת שם" }).click();
  await expect(mine.getByRole("status")).toHaveText("נשמר");
});

test("The Hebrew spelling is רייזאפ everywhere", async ({ page }) => {
  await signIn(page);
  for (const path of ["/", "/settings", "/me", "/settings/riseup", "/settings/syncs", "/settings/audit", "/settings/monitoring", "/privacy"]) {
    await page.goto(path);
    const text = await page.locator("body").innerText();
    expect(text, path).not.toContain("ריסאפ");
    expect(text, path).not.toContain("RiseUp");
  }
});

test("Syncs page: a new run, a run without changes and an expired token", async ({ page }) => {
  const shopName = `סופר שכונתי ${uid()}`;
  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=2017&shop=${encodeURIComponent(shopName)}`);
  await page.request.post(`${FAKE}/__expired?on=0`);

  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("נוספו 3 תנועות — לאישור ←");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("אין תנועות חדשות");
  await page.request.post(`${FAKE}/__expired?on=1`);
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status")).toHaveText("הסנכרון לא עבד");
  await page.request.post(`${FAKE}/__expired?on=0`);

  // Home tells both people that the connection expired. The pill opens the fix.
  await page.goto("/");
  await expect(page.getByTestId("admin-badge")).toContainText("חיבור רייזאפ פג");
  await shot(page, "home-admin-badge");
  await page.getByRole("link", { name: "חיבור רייזאפ פג" }).click();
  await expect(page).toHaveURL(/\/settings\/riseup$/);
  await page.goto("/");
  await signIn(page, "partner@example.com");
  await page.goto("/");
  await expect(page.getByTestId("admin-badge")).toContainText("חיבור רייזאפ פג");
  await signIn(page);

  // ניהול leads with what needs attention and then the connections.
  await page.goto("/settings");
  await expect(page.getByTestId("attention")).toContainText("רייזאפ");
  await expect(page.getByTestId("attention")).toContainText("צריך טוקן חדש");
  await shot(page, "manage-overview");
  // The token is mine: "שלי" says it too.
  await page.goto("/me");
  await expect(page.getByTestId("conn-riseup")).toContainText("צריך טוקן חדש");
  await page.goto("/settings");
  await page.getByRole("link", { name: "היסטוריית עדכונים" }).click();
  await expect(page).toHaveURL(/\/settings\/syncs$/);

  // One line per connection at the top, the failing one says since when.
  const line = page.getByTestId("card-riseup-Test");
  await expect(line).toContainText("רייזאפ · Test");
  await expect(line).toContainText(/צריך טוקן חדש מאז \d\d:\d\d \(ניסיון אחד\)/);

  // Day header, then the failure (with what to do), quiet runs folded, and the run with news.
  await expect(page.getByRole("heading", { name: "היום" })).toBeVisible();
  const rows = page.getByTestId("sync-list").getByRole("listitem");
  await expect(rows.nth(0)).toContainText("רייזאפ · Test");
  await expect(rows.nth(0)).toContainText("צריך טוקן חדש");
  await expect(rows.nth(0)).toContainText("צריך טוקן חדש ברייזאפ");
  await expect(rows.nth(0)).toHaveAttribute("data-kind", "failed");
  await expect(rows.nth(0).getByRole("link", { name: /לרייזאפ/ })).toHaveAttribute("href", "/settings/riseup");
  await expect(rows.nth(1)).toContainText(/(עדכון אחד|\d+ עדכונים) בלי חדש/);
  await expect(rows.nth(2)).toContainText("3 חדשות");
  await expect(rows.nth(2)).toHaveText(/\d\d:\d\d/);

  // Open the run with news: what it found, and a link to the row in the inbox.
  const found = rows.nth(2);
  await expect(rows.nth(1).getByTestId("run-details")).toHaveCount(0);
  await found.locator("summary").click();
  // The head parts (time, source, count) are spaced, not glued together.
  expect(await found.locator("summary").evaluate((el) => getComputedStyle(el).columnGap)).toBe("8px");
  const shopLine = found.getByTestId("run-details").getByRole("listitem").filter({ hasText: shopName });
  await expect(shopLine).toContainText("₪77.77");
  await expect(shopLine).toContainText(`10/02/2017`);
  await expect(shopLine).toContainText("מכולת");
  await expect(shopLine).toContainText("חדשה");
  await shot(page, "sync-run-details");
  await shopLine.getByRole("link", { name: "לאישור מהבנק" }).click();
  await expect(page).toHaveURL(/\/expenses\/inbox#tx-g\d+-a$/);
  const target = new URL(page.url()).hash.slice(1);
  await expect(page.locator(`[id="${target}"]`)).toContainText(shopName);
  await page.goBack();
  await expect(found.getByRole("link", { name: "לאישור ←" })).toBeVisible();

  // After everything is approved, the run says so: no link to an empty inbox.
  await clearInbox(page);
  await page.goto("/settings/syncs");
  const after = page.getByTestId("sync-list").getByRole("listitem").filter({ hasText: "3 חדשות" }).first();
  await expect(after.getByRole("link", { name: "לאישור ←" })).toHaveCount(0);
  await after.locator("summary").click();
  await expect(after.getByTestId("run-details").getByRole("listitem").filter({ hasText: shopName })).toContainText("אושרה");
  await shot(page, "sync-run-approved");

  // Filter by source: one row of chips.
  await page.getByTestId("filters").getByRole("link", { name: "מייל" }).click();
  await expect(page).toHaveURL(/source=gmail/);
  await expect(page.getByTestId("sync-list").getByText("רייזאפ")).toHaveCount(0);
  await expect(page.locator('[data-testid^="card-riseup"]')).toHaveCount(0);
});

test("RiseUp: tick several rows, then approve or ignore them together", async ({ page }, testInfo) => {
  // A past year: an expense dated in the future is not valid, so approve would fail.
  const year = 2002 + testInfo.retry;
  const shopName = `סופר שכונתי ${uid()}`;
  await signIn(page);
  await page.request.post(`${FAKE}/__expired?on=0`);
  // Start with an empty inbox: other tests leave rows from their own years.
  await clearInbox(page);
  await page.request.post(`${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}&twin=1`);
  expect((await page.request.post("/api/riseup/sync")).status()).toBe(200);

  await page.goto("/expenses/inbox");
  const rows = page.getByTestId("inbox").getByRole("listitem");
  const shop = rows.filter({ hasText: shopName });
  await expect(shop).toHaveCount(2);
  const bar = page.getByTestId("inbox-actions");
  // Nothing ticked: the bar approves everything, as before.
  await expect(bar.getByRole("button", { name: /^אישור הכול/ })).toBeVisible();

  // Tick both rows of the shop: the bar acts on the ticked ones.
  await shop.nth(0).getByRole("checkbox", { name: /^בחירה:/ }).check();
  await expect(bar.getByTestId("picked-count")).toHaveText("נבחרה תנועה אחת");
  await shop.nth(1).getByRole("checkbox", { name: /^בחירה:/ }).check();
  await expect(bar.getByTestId("picked-count")).toHaveText("נבחרו 2 תנועות");
  await expect(bar.getByRole("button", { name: "אישור (2)" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "התעלם (2)" })).toBeVisible();
  // The primary button is the last thing above the bottom nav.
  expect((await bar.boundingBox())!.y).toBeGreaterThan((await shop.nth(1).boundingBox())!.y);
  await shot(page, "inbox-picked");

  // Ignore both: one toast with the count and the sum, one "ביטול" for both.
  await bar.getByRole("button", { name: "התעלם (2)" }).click();
  await expect(shop).toHaveCount(0);
  const toast = page.getByTestId("flash-toast");
  await expect(toast).toContainText("התעלמנו מ־2 תנועות · ₪111.10");
  await toast.getByRole("button", { name: "ביטול" }).click();
  await expect(shop).toHaveCount(2);
  // Nothing stays ticked after the decision.
  await expect(bar.getByRole("button", { name: /^אישור הכול/ })).toBeVisible();

  // Approve both, each with the category on its own row.
  const first = shop.filter({ hasText: "₪77.77" });
  await first.getByLabel(/קטגוריה/).selectOption("בית");
  await first.getByRole("checkbox", { name: /^בחירה:/ }).check();
  await shop.filter({ hasText: "₪33.33" }).getByRole("checkbox", { name: /^בחירה:/ }).check();
  await bar.getByRole("button", { name: "אישור (2)" }).click();
  await expect(shop).toHaveCount(0);
  await expect(page.getByTestId("flash-toast")).toContainText("נוספו 2 הוצאות");

  // "בחירת הכול" ticks every row; "ניקוי הבחירה" clears them.
  await rows.first().getByRole("checkbox").check();
  await bar.getByRole("button", { name: "בחירת הכול" }).click();
  for (const box of await page.getByTestId("inbox").getByRole("checkbox").all()) await expect(box).toBeChecked();
  await bar.getByRole("button", { name: "ניקוי הבחירה" }).click();
  await expect(page.getByTestId("inbox").getByRole("checkbox", { checked: true })).toHaveCount(0);

  // Leave the inbox empty for other tests.
  await bar.getByRole("button", { name: /^אישור הכול/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  // 77.77 + 33.33 (picked) + 88.88 + 50 (all). The picked one with בית is there.
  await page.goto(`/expenses?month=${year}-02`);
  await expect(page.getByTestId("month-total")).toHaveText("₪249.98");
  await expect(page.locator(".cat-bars li", { hasText: "בית" })).toBeVisible();
});

// Same file as the sync tests on purpose: they share the fake RiseUp server and the inbox,
// so they must run one after the other in one worker.
test("RiseUp: a business approved before is remembered and approved in one tap", async ({ page }, testInfo) => {
  const year = 2012 + testInfo.retry;
  const shopName = `סופר שכונתי ${uid()}`;
  const reset = `${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}`;
  // Partner must have signed in once, so there is a second person to pick.
  await signIn(page, "partner@example.com");
  await signIn(page);
  await page.request.post(`${FAKE}/__expired?on=0`);
  // Start with an empty inbox: other tests leave rows from their own years.
  await clearInbox(page);
  await page.request.post(`${reset}&twin=1`);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();

  // Approve the shop with a category and payer. The app remembers both for this business.
  await page.goto("/expenses/inbox");
  const rows = page.getByTestId("inbox").getByRole("listitem");
  const shop = rows.filter({ hasText: shopName });
  await shop.first().getByLabel(/קטגוריה/).selectOption("אוכל בחוץ");
  await shop.first().getByLabel(/מי שילם/).selectOption({ label: "Partner" });
  // The shop has two rows: approve only the first one.
  await expect(shop).toHaveCount(2);
  await shop.first().getByRole("button", { name: /^אישור/ }).click();
  // The other row shows the remembered category right away, without a reload.
  await expect(shop).toHaveCount(1);
  await expect(shop).toContainText("מוכר מהפעם הקודמת");
  await expect(shop.getByLabel(/קטגוריה/)).toHaveValue("אוכל בחוץ");
  await shop.getByRole("button", { name: /^אישור/ }).click();
  await expect(shop).toHaveCount(0);

  // The same business comes again, plus a restaurant that is still new.
  await page.request.post(reset);
  await page.goto("/settings/riseup");
  await page.getByRole("button", { name: "עדכן עכשיו" }).click();
  await expect(page.getByRole("status").filter({ hasText: /נוספו \d+ תנועות/ })).toBeVisible();
  await page.goto("/expenses/inbox");
  const again = rows.filter({ hasText: shopName });
  await expect(again).toContainText("מוכר מהפעם הקודמת");
  await expect(again.getByLabel(/קטגוריה/)).toHaveValue("אוכל בחוץ");
  await expect(again.getByLabel(/מי שילם/)).toHaveValue("partner@example.com");
  await expect(rows.filter({ hasText: "מסעדה" }).first()).not.toContainText("מוכר מהפעם הקודמת");
  await shot(page, "inbox-known");

  const known = page.getByRole("button", { name: /אישור כל המוכרים/ });
  await known.click();
  // Items are left: stay in the inbox, with the toast and the count.
  await expect(page).toHaveURL(/\/expenses\/inbox$/);
  await expect(page.getByTestId("flash-toast")).toContainText("נוספה הוצאה אחת");
  await expect(rows.filter({ hasText: "מסעדה" }).first()).toBeVisible();
  await shot(page, "work-069-approve-known");
  await expect(rows.filter({ hasText: shopName })).toHaveCount(0);
  await expect(rows.filter({ hasText: "מסעדה" }).first()).toBeVisible();
  await expect(known).toHaveCount(0);

  // Leave the inbox empty for other tests.
  await clearInbox(page);
});

test("RiseUp settings: a card owner is the default payer in the inbox", async ({ page }, testInfo) => {
  await signIn(page, "partner@example.com");
  await signIn(page);
  await page.request.post(`${FAKE}/__reset?year=${2030 + testInfo.retry}`);
  await page.request.post(`${FAKE}/__expired?on=0`);
  expect((await page.request.post("/api/riseup/sync")).status()).toBe(200);

  await page.goto("/settings/riseup");
  const owners = page.getByTestId("card-owners");
  const visa = owners.getByRole("group", { name: "ויזה" });
  await visa.getByRole("button", { name: "Partner" }).click();
  await expect(owners.getByRole("status")).toHaveText("נשמר");
  await page.reload();
  await expect(visa.getByRole("button", { name: "Partner" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "card-owner");

  await page.goto("/expenses/inbox");
  const first = page.getByTestId("inbox").getByRole("listitem").first();
  await expect(first.getByLabel(/מי שילם/)).toHaveValue("partner@example.com");

  // Back to "whoever approves".
  await page.goto("/settings/riseup");
  await visa.getByRole("button", { name: "לפי מי שמאשר" }).click();
  await expect(owners.getByRole("status")).toHaveText("נשמר");
  await expect(visa.getByRole("button", { name: "לפי מי שמאשר" })).toHaveAttribute("aria-pressed", "true");
});

test("RiseUp: approve-all leaves 'כנראה כבר נרשם' rows for a person to decide (#1640)", async ({ page }, testInfo) => {
  const year = 2008 + testInfo.retry;
  const shopName = `סופר שכונתי ${uid()}`;
  await signIn(page);
  await page.request.post(`${FAKE}/__expired?on=0`);
  await clearInbox(page);
  // A hand-written expense of the same amount near the bank one, so the coffee row is marked.
  await page.goto("/expenses/new");
  await page.getByLabel("סכום (₪)").fill("50");
  await page.getByRole("radio", { name: "אחר" }).check();
  await page.getByLabel("תאריך", { exact: true }).fill(`${year}-02-11`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.request.post(`${FAKE}/__reset?year=${year}&shop=${encodeURIComponent(shopName)}`);
  expect((await page.request.post("/api/riseup/sync")).status()).toBe(200);

  await page.goto("/expenses/inbox");
  const rows = page.getByTestId("inbox").getByRole("listitem");
  const coffee = rows.filter({ hasText: "קפה" });
  await expect(rows).toHaveCount(3);
  await expect(coffee).toContainText("כנראה כבר נרשם");
  // The button counts only the rows it will add.
  await page.getByRole("button", { name: "אישור הכול (2)" }).click();
  await expect(page.getByTestId("flash-toast")).toHaveText(/^נוספו 2 הוצאות · אחת נשארה לבדיקה/);
  await expect(rows).toHaveCount(1);
  await expect(coffee).toBeVisible();
  await expect(page.getByRole("button", { name: /אישור הכול/ })).toHaveCount(0);
  await shot(page, "inbox-held");
  await clearInbox(page);
});
