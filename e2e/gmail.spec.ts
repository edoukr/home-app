import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

const FAKE = "http://localhost:3101";

/** "נתק" asks first: tap it, then confirm. */
async function disconnect(page: Page) {
  await page.getByRole("button", { name: "נתק את המייל", exact: true }).click();
  await expect(page.getByText("לנתק את המייל? קבלות חדשות לא ייקלטו")).toBeVisible();
  await page.getByRole("button", { name: "כן, לנתק", exact: true }).click();
}

/** Start from "not connected": state is shared across tests and retries. */
async function disconnectIfConnected(page: Page) {
  await page.goto("/settings/gmail");
  if (await page.getByRole("button", { name: "נתק את המייל", exact: true }).count()) {
    await disconnect(page);
    await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
  }
}

test("Gmail: connect, sync a receipt, reconnect after invalid_grant, disconnect", async ({ page }) => {
  await signIn(page);
  await disconnectIfConnected(page);
  const stamp = Date.now();
  const sender = `orders${stamp}@shop-e2e.com`;
  await page.request.post(`${FAKE}/__grant?bad=0`);
  await page.request.post(`${FAKE}/__gmail?n=${stamp}&sender=${sender}`);

  // A store with a sender, so the mail counts.
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(`סופר שכונתי ${stamp}`);
  await page.getByLabel("שולחי חשבוניות במייל").fill(sender);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  // The sender reads left to right, and saving a store opened from here comes back here.
  await page.goto("/settings/gmail");
  const row = page.getByTestId("gmail-senders").getByRole("link", { name: new RegExp(`סופר שכונתי ${stamp}`) });
  await expect(row.locator("span[dir=ltr]")).toHaveText(sender);
  await row.click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/gmail$/);

  // "שלי" links to the page. Not connected yet.
  await page.goto("/me");
  await page.getByTestId("connections").getByRole("link", { name: /^מייל/ }).first().click();
  await expect(page).toHaveURL(/\/settings\/gmail$/);
  await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");

  // Connect: Google gets the right request, and we come back connected.
  await page.getByRole("button", { name: "חבר Gmail" }).click();
  await expect(page.getByRole("status")).toHaveText("Gmail חובר");
  await expect(page).toHaveURL(/\/settings\/gmail$/);
  await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  const state = await (await page.request.get(`${FAKE}/__state`)).json();
  expect(state.authQuery).toMatchObject({
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    access_type: "offline",
    prompt: "consent",
    login_hint: "e2e@example.com",
  });
  await expect(page.getByRole("button", { name: "חבר Gmail" })).toHaveCount(0);

  // "שלי" agrees right away, before any sync run is logged.
  await page.goto("/me");
  await expect(page.getByTestId("conn-gmail")).not.toContainText("לא מחובר");
  await expect(page.getByTestId("conn-gmail")).toContainText("מייל");

  // Sync: the mail is saved once, and not again.
  const first = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(first.gmail).toMatchObject({ accounts: 1, ok: true, fetched: 1, added: 1 });
  const second = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(second.gmail).toMatchObject({ ok: true, fetched: 0, added: 0 });
  await page.goto("/settings/syncs?source=gmail");
  await expect(page.getByTestId("sync-list")).toContainText("מייל · Test");
  await expect(page.getByTestId("sync-list")).toContainText("חדשה אחת");

  // Open the run: the mail (store, subject), the parsed order, and that it has no bank match yet.
  const mailRun = page.getByTestId("sync-list").getByRole("listitem").filter({ hasText: "חדשה אחת" }).first();
  await mailRun.locator("summary").click();
  const line = mailRun.getByTestId("run-details").getByRole("listitem");
  await expect(line).toContainText(`סופר שכונתי ${stamp} · ההזמנה שלך`);
  await expect(line).toContainText("סה״כ ₪77.77 · פריט אחד");
  await expect(line).toContainText("עוד לא הותאם");
  await expect(line).not.toContainText("הזמנה מחנות");

  // invalid_grant: needs a reconnect, on both pages.
  await page.request.post(`${FAKE}/__grant?bad=1`);
  await page.request.post("/api/sync?source=gmail");
  await page.goto("/settings/gmail");
  await expect(page.getByTestId("gmail-status")).toHaveText("צריך לחבר מחדש");
  await page.goto("/settings/syncs?source=gmail");
  await expect(page.getByTestId("card-gmail-Test")).toContainText(/מנותק מאז \d\d:\d\d/);
  const failed = page.getByTestId("sync-list").getByRole("listitem").first();
  await expect(failed).toHaveAttribute("data-kind", "failed");
  await expect(failed).toContainText("צריך לחבר מחדש את המייל של Test");
  // ניהול says it too.
  await page.goto("/settings");
  await expect(page.getByTestId("attention")).toContainText("המייל שלך");
  await expect(page.getByTestId("attention")).not.toContainText("המייל של Test");

  await page.request.post(`${FAKE}/__grant?bad=0`);
  // The person's own home shows one quiet line.
  await page.goto("/");
  await expect(page.getByTestId("gmail-reconnect")).toHaveText("המייל שלך התנתק · חיבור מחדש ←");
  await shot(page, "gmail-reconnect-home");
  // One tap on the line goes to Google, and back connected. The line is gone.
  await page.goto("/");
  await page.getByRole("link", { name: /חיבור מחדש/ }).click();
  await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  await page.goto("/");
  await expect(page.getByTestId("gmail-reconnect")).toHaveCount(0);
  // The old failure is over: no pill on home, no row in ניהול.
  await expect(page.getByTestId("admin-badge").filter({ hasText: "המייל" })).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.getByTestId("attention").filter({ hasText: "מנותק" })).toHaveCount(0);

  // Disconnect: revoked at Google and gone.
  await page.goto("/settings/gmail");
  const before = (await (await page.request.get(`${FAKE}/__state`)).json()).revoked;
  // One tap only asks: still connected, nothing revoked. "לא, להשאיר" keeps it.
  // A quiet rose text link, not a main button, below the senders.
  await expect(page.getByRole("button", { name: "נתק את המייל", exact: true })).toHaveClass(/text-button-danger/);
  await page.getByRole("button", { name: "נתק את המייל", exact: true }).click();
  await shot(page, "gmail-disconnect-confirm");
  await page.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  expect((await (await page.request.get(`${FAKE}/__state`)).json()).revoked).toBe(before);
  await disconnect(page);
  await expect(page.getByRole("status")).toHaveText("Gmail נותק");
  await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
  expect((await (await page.request.get(`${FAKE}/__state`)).json()).revoked).toBe(before + 1);
  const after = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(after.gmail.accounts).toBe(0);
});

test("Gmail: the 60-day backfill reads 3 pages over 3 runs, then stops", async ({ page }) => {
  await signIn(page);
  await disconnectIfConnected(page);
  const stamp = Date.now() + 1;
  const sender = `orders${stamp}@shop-e2e.com`;
  await page.request.post(`${FAKE}/__grant?bad=0`);
  await page.request.post(`${FAKE}/__gmail?n=${stamp}&sender=${sender}&pages=3`);
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(`חנות השלמה ${stamp}`);
  await page.getByLabel("שולחי חשבוניות במייל").fill(sender);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  await page.goto("/settings/gmail");
  await page.getByRole("button", { name: "חבר Gmail" }).click();
  await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  await expect(page.getByTestId("gmail-backfill")).toHaveText("מייבא הזמנות של 60 הימים האחרונים… (0 עד עכשיו)");

  // Run 1 and 2: 2 mails each (plus the regular 3-day mail on run 1).
  const one = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(one.gmail).toMatchObject({ ok: true, fetched: 3 });
  await page.goto("/settings/gmail");
  await expect(page.getByTestId("gmail-backfill")).toHaveText("מייבא הזמנות של 60 הימים האחרונים… (2 עד עכשיו)");
  const two = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(two.gmail).toMatchObject({ ok: true, fetched: 2 });
  await page.goto("/settings/gmail");
  await expect(page.getByTestId("gmail-backfill")).toContainText("(4 עד עכשיו)");
  await shot(page, "gmail-backfill");

  // Run 3 reads the last page and finishes.
  const three = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(three.gmail).toMatchObject({ ok: true, fetched: 2 });
  await page.goto("/settings/gmail");
  await expect(page.getByTestId("gmail-backfill")).toHaveCount(0);

  // Done: later runs do not read old mail again.
  const four = await (await page.request.post("/api/sync?source=gmail")).json();
  expect(four.gmail).toMatchObject({ ok: true, fetched: 0 });

  await page.goto("/settings/syncs?source=gmail");
  await expect(page.getByTestId("sync-list")).toContainText("קריאת 60 ימים אחורה · 6 מיילים");
  await page.goto("/settings/gmail");
  await disconnect(page);
  await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
});

test("Syncs: two Gmail accounts show two names, and the person filter works", async ({ page }) => {
  await page.request.post(`${FAKE}/__grant?bad=0`);
  await page.request.post(`${FAKE}/__gmail?n=${Date.now() + 2}&sender=nobody@shop-e2e.com`);
  for (const email of ["e2e@example.com", "partner@example.com"]) {
    await signIn(page, email);
    await disconnectIfConnected(page);
    await page.getByRole("button", { name: "חבר Gmail" }).click();
    await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  }
  await page.request.post("/api/sync?source=gmail");

  // Healthy connection: no reconnect line on home.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "היי Partner" })).toBeVisible();
  await expect(page.getByTestId("gmail-reconnect")).toHaveCount(0);
  // The history is an admin screen.
  await signIn(page);

  await page.goto("/settings/syncs?source=gmail");
  await expect(page.getByTestId("card-gmail-Test")).toContainText("מייל · Test");
  await expect(page.getByTestId("card-gmail-Partner")).toContainText("מייל · Partner");
  const list = page.getByTestId("sync-list");
  await expect(list).toContainText("מייל · Test");
  await expect(list).toContainText("מייל · Partner");

  const chips = page.getByTestId("people-filters");
  // One chip and one row per person, however many runs there are.
  await expect(chips.getByRole("link", { name: "Partner" })).toHaveCount(1);
  await expect(chips.getByRole("link", { name: "Test" })).toHaveCount(1);
  await expect(page.getByTestId("card-gmail-Partner")).toHaveCount(1);
  await chips.getByRole("link", { name: "Partner" }).click();
  await expect(page).toHaveURL(/person=Partner/);
  await expect(page).toHaveURL(/source=gmail/);
  await expect(list).toContainText("מייל · Partner");
  await expect(list).not.toContainText("מייל · Test");
  await shot(page, "syncs-by-person");

  // Clean up: disconnect both.
  for (const email of ["partner@example.com", "e2e@example.com"]) {
    await signIn(page, email);
    await page.goto("/settings/gmail");
    await disconnect(page);
    await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
  }
});

test("Gmail: the callback refuses a missing or forged state", async ({ page, request }) => {
  expect((await request.get("/api/gmail/connect", { maxRedirects: 0 })).status()).toBe(307);
  await signIn(page);
  await disconnectIfConnected(page);
  await page.goto("/api/gmail/callback?code=fake-code&state=forged");
  await expect(page.getByRole("status")).toHaveText("החיבור נכשל, נסו שוב");
  await expect(page).toHaveURL(/\/settings\/gmail$/);
  await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
});

test("Gmail page lists the watched stores and links to them", async ({ page }) => {
  await signIn(page);
  const stamp = Date.now();
  const name = `שופרסל ${stamp}`;
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByLabel("שולחי חשבוניות במייל").fill(`a${stamp}@shufersal.example, @shufersal.example`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
  await expect(page.getByTestId("stores").getByRole("link", { name: new RegExp(`${name}[\\s\\S]*מייל: 2 שולחים`) })).toBeVisible();

  await page.goto("/settings/gmail");
  const list = page.getByTestId("gmail-senders");
  await expect(list).toContainText("קורא מיילים מ:");
  await shot(page, "gmail-senders");
  await list.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(/\/settings\/stores\/[^/]+$/);
  await expect(page.getByLabel("שולחי חשבוניות במייל")).toHaveValue(/shufersal/);
});

async function addWatchedStore(page: Page, stamp: number) {
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(`חנות מייל ${stamp}`);
  await page.getByLabel("שולחי חשבוניות במייל").fill(`orders${stamp}@shop-e2e.com`);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);
}

test("Home: the partner sees the connect line, dismisses it, and it stays hidden", async ({ page }) => {
  await signIn(page);
  await addWatchedStore(page, Date.now() + 10);
  await signIn(page, "partner@example.com");
  await disconnectIfConnected(page);
  await page.goto("/");
  const line = page.getByTestId("gmail-connect");
  await expect(line).toContainText("חיבור המייל שלך, לקבלות מהחנויות");
  await shot(page, "gmail-connect-home");
  await line.getByRole("button", { name: "לא עכשיו" }).click();
  await expect(line).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("gmail-connect")).toHaveCount(0);
});

test("Home: connecting from the line returns home with a note", async ({ page }) => {
  await signIn(page);
  await disconnectIfConnected(page);
  await page.request.post(`${FAKE}/__grant?bad=0`);
  await addWatchedStore(page, Date.now() + 11);
  await page.goto("/");
  await page.getByTestId("gmail-connect").getByRole("link", { name: /חיבור המייל שלך/ }).click();
  await expect(page.getByRole("status")).toHaveText("המייל חובר");
  // One-time note: the URL is clean, so reload shows no note.
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByTestId("home-greeting")).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByTestId("gmail-connect")).toHaveCount(0);
  await page.goto("/settings/gmail");
  await expect(page.getByTestId("gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  await disconnect(page);
  await expect(page.getByTestId("gmail-status")).toHaveText("לא מחובר");
});

test("Privacy: a person connects and disconnects their own Gmail there, and finds the page from home", async ({ page }) => {
  await page.request.post(`${FAKE}/__grant?bad=0`);
  await signIn(page, "partner@example.com");
  await disconnectIfConnected(page);

  // Linked from ניהול and from the Gmail page.
  await page.goto("/settings");
  await page.getByRole("link", { name: "פרטיות" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.locator('.room-header[data-paint="sky"] h1')).toHaveText("פרטיות");
  await page.goto("/settings/gmail");
  await page.getByRole("link", { name: "פרטיות" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByText("בניהול")).toHaveCount(0);

  await expect(page.getByTestId("privacy-gmail-status")).toHaveText("לא מחובר");
  await page.getByRole("button", { name: "חבר Gmail" }).click();
  await expect(page.getByRole("status")).toHaveText("Gmail חובר");
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByTestId("privacy-gmail-status")).toHaveText("מחובר: e2e.person@gmail.example");
  await shot(page, "privacy-gmail");

  await disconnect(page);
  await expect(page.getByRole("status")).toHaveText("Gmail נותק");
  await expect(page.getByTestId("privacy-gmail-status")).toHaveText("לא מחובר");
  await expect(page).toHaveURL(/\/privacy/);
});

test("Privacy: signed out sees the text, no Gmail buttons, and login links to it", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "פרטיות" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByTestId("privacy-gmail")).toHaveCount(0);
});

test("coming back to the office from Google shows the note once", async ({ page }) => {
  await signIn(page);
  for (const [key, text] of [["connected", "המייל חובר"], ["failed", "החיבור נכשל, נסו שוב"]] as const) {
    await page.goto(`/expenses?gmail=${key}`);
    await expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
    await expect(page).toHaveURL(/\/expenses$/);
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(0);
  }
  await page.goto("/expenses?gmail=constructor");
  await expect(page.getByRole("status").filter({ hasText: "המייל" })).toHaveCount(0);
});

test("Gmail: the old ingest routes are gone", async ({ request }) => {
  expect((await request.post("/api/mail/ingest", { data: {}, maxRedirects: 0 })).status()).not.toBe(200);
  expect((await request.get("/api/mail/senders", { maxRedirects: 0 })).status()).not.toBe(200);
});
