import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

// One fake Home Assistant (e2e/fake-ha.mjs) for the whole run: tests here go one by one.
const FAKE = "http://localhost:3101";
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${FAKE}/__ha/reset`);
  await signIn(page);
});

test.afterAll(async ({ request }) => {
  await request.post(`${FAKE}/__ha/reset`);
});

type Call = { domain: string; service: string; data: Record<string, unknown> };

async function calls(page: Page): Promise<Call[]> {
  return (await page.request.get(`${FAKE}/__ha/calls`)).json();
}

async function openRoom(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp(`^${name} ·`) }).click();
  await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
}

async function expectCall(page: Page, call: Call) {
  await expect.poll(() => calls(page)).toContainEqual(call);
}

test("its own room from the plan; shows temperatures, scripts, rooms and automations", async ({ page }) => {
  await page.goto("/");
  await page.locator(".plan").getByRole("link", { name: /בית חכם/ }).click();
  await expect(page).toHaveURL(/\/smart-home$/);
  await expect(page.getByRole("heading", { name: "בית חכם", level: 1 })).toBeVisible();
  await expect(page.locator(".room-header")).toHaveAttribute("data-paint", "lilac");
  await expect(page.getByRole("group", { name: "בית חכם" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "משימות" })).toHaveCount(0);

  const temps = page.getByRole("list", { name: "טמפרטורות" }).getByRole("listitem");
  await expect(temps).toHaveText(["סלון17°", "חדר שינה15.5°", "בחוץ13.5°"]);

  await expect(page.locator(".ha-script strong")).toHaveText(["אורות ערב", "ארוחת ערב", "לכבות הכל"]);
  await expect(page.getByRole("button", { name: "ארוחת ערב רץ עכשיו" })).toHaveAttribute("aria-busy", "true");

  // Scenes first, then what is on now, then rooms.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["תרחישים", "פועל עכשיו", "לפי חדר"]);
  await expect(page.getByTestId("automation-on")).toHaveText([
    "אוטומטי: ערב (שעה וחצי לפני השקיעה)",
    "אוטומטי: ארוחת ערב (19:00)",
  ]);

  const now = page.getByTestId("on-now-row");
  await expect(now).toHaveCount(3);
  await expect(now.nth(0)).toContainText("ליד החלון");
  await expect(now.nth(0)).toContainText("סלון · 50%");
  await expect(now.nth(1)).toContainText("סלון · קירור 24°");
  await expect(now.nth(2)).toContainText("עוד · דולק");

  const rooms = page.getByRole("button", { name: /^(סלון|מטבח|חדר שינה|עוד) ·/ });
  await expect(rooms).toHaveText(["סלון · מזגן, 3 אורות←", "מטבח · אור אחד←", "חדר שינה · מזגן, אור אחד←", "עוד · אור אחד←"]);
  await shot(page, "smart-home");

  await openRoom(page, "סלון");
  await expect(page.getByRole("switch", { name: "סלון: ליד החלון" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("slider", { name: "עוצמה: סלון: ליד החלון" })).toHaveValue("50");
  await expect(page.getByRole("switch", { name: "סלון: מנורה עומדת" })).toBeDisabled();

  await page.getByRole("button", { name: "→ כל הבית" }).click();
  await page.getByText("כל האוטומציות").click();
  const automations = page.getByTestId("automation");
  await expect(automations).toHaveCount(3);
  await expect(automations.nth(1)).toContainText("ארוחת ערב (19:00)");
  await expect(automations.nth(1)).toContainText("רץ לאחרונה: 01/12/2026 19:00");
  await expect(page.getByText("Undo")).toHaveCount(0);
});

test("on now: turn all off, then undo", async ({ page }) => {
  await page.goto("/smart-home");
  const now = page.getByTestId("on-now-row");
  await expect(now).toHaveCount(3);
  await page.getByRole("button", { name: "לכבות הכול" }).click();
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.wiz_tunable_white_5cf14a" } });
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.balcony" } });
  await expectCall(page, { domain: "climate", service: "turn_off", data: { entity_id: "climate.living_room_living_room_ac" } });
  await expect(page.getByTestId("off-toast")).toContainText("כובו 3 מכשירים");
  await expect(page.getByTestId("all-off")).toHaveText("הכול כבוי", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "לכבות הכול" })).toHaveCount(0);
  await shot(page, "smart-home-all-off");

  await page.getByTestId("off-toast").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByTestId("off-toast")).toHaveCount(0);
  await expectCall(page, { domain: "light", service: "turn_on", data: { entity_id: "light.balcony" } });
  await expect(now).toHaveCount(3, { timeout: 15_000 });
});

test("on now: a switch there turns the device off and says done", async ({ page }) => {
  await page.goto("/smart-home");
  const sw = page.getByRole("switch", { name: "עוד: Balcony" });
  await sw.click();
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.balcony" } });
  await expect(page.getByTestId("on-now-row")).toHaveCount(2, { timeout: 15_000 });
});

test("a room opens with its controls and goes back", async ({ page }) => {
  await page.goto("/smart-home");
  await openRoom(page, "חדר שינה");
  await expect(page.getByRole("heading", { name: "פועל עכשיו" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "חדר שינה: מזגן" })).toBeVisible();
  await page.getByRole("button", { name: "→ כל הבית" }).click();
  await expect(page.getByRole("heading", { name: "פועל עכשיו" })).toBeVisible();
});

test("runs a script", async ({ page }) => {
  await page.goto("/smart-home");
  await page.getByRole("button", { name: "אורות ערב", exact: true }).click();
  await expectCall(page, { domain: "script", service: "turn_on", data: { entity_id: "script.evening_lights" } });
});

test("runs an automation now, and turns one off and on", async ({ page }) => {
  await page.goto("/smart-home");
  const left = "כולם יצאו: האורות כבים";
  await page.getByText("כל האוטומציות").click();
  await page.getByRole("button", { name: `הרצה עכשיו: ${left}` }).click();
  await expectCall(page, {
    domain: "automation",
    service: "trigger",
    data: { entity_id: "automation.presence_everyone_left_lights_off" },
  });
  await expect(page.getByTestId("automation").nth(2)).toContainText(/רץ לאחרונה: היום \d\d:\d\d/);

  // On: a line under the scenes. Off: only in the full list, where it can be turned on again.
  const dinner = page.getByRole("switch", { name: "ארוחת ערב (19:00)" });
  const line = page.getByTestId("automation-on").filter({ hasText: "ארוחת ערב (19:00)" });
  await expect(line).toHaveCount(1);
  await dinner.click();
  await expectCall(page, { domain: "automation", service: "turn_off", data: { entity_id: "automation.lights_2_dinner_time_19_00" } });
  await expect(line).toHaveCount(0);
  await expect(dinner).toHaveAttribute("aria-checked", "false");
  await dinner.click();
  await expect(line).toHaveCount(1);
});

test("switches a light and sets its brightness", async ({ page }) => {
  await page.goto("/smart-home");
  await openRoom(page, "סלון");
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  await inner.click();
  await expect(inner).toHaveAttribute("aria-checked", "true");
  await expectCall(page, { domain: "light", service: "turn_on", data: { entity_id: "light.wiz_tunable_white_5b4ca4" } });

  const slider = page.getByRole("slider", { name: "עוצמה: סלון: פנימית" });
  await slider.fill("30");
  await expectCall(page, {
    domain: "light",
    service: "turn_on",
    data: { entity_id: "light.wiz_tunable_white_5b4ca4", brightness_pct: 30 },
  });
  await expect(slider).toHaveValue("30");

  await inner.click();
  await expect(inner).toHaveAttribute("aria-checked", "false");
  await expect(slider).toHaveCount(0);
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.wiz_tunable_white_5b4ca4" } });
});

test("controls an AC: on, temperature, mode, fan, off", async ({ page }) => {
  await page.goto("/smart-home");
  await openRoom(page, "חדר שינה");
  const ac = page.getByRole("switch", { name: "חדר שינה: מזגן" });
  const entity_id = "climate.bedroom_bedroom_ac";
  await expect(ac).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("group", { name: "טמפרטורה: חדר שינה: מזגן" })).toHaveCount(0);

  await ac.click();
  await expect(ac).toHaveAttribute("aria-checked", "true");
  await expectCall(page, { domain: "climate", service: "turn_on", data: { entity_id } });

  const temp = page.getByRole("group", { name: "טמפרטורה: חדר שינה: מזגן" });
  await expect(temp.locator("output")).toHaveText("26°");
  await temp.getByRole("button", { name: "להוריד מעלה" }).click();
  await expect(temp.locator("output")).toHaveText("25°");
  await expectCall(page, { domain: "climate", service: "set_temperature", data: { entity_id, temperature: 25 } });

  const heat = page.getByRole("group", { name: "מצב: חדר שינה: מזגן" }).getByRole("button", { name: "חימום" });
  await heat.click();
  await expect(heat).toHaveAttribute("aria-pressed", "true");
  await expectCall(page, { domain: "climate", service: "set_hvac_mode", data: { entity_id, hvac_mode: "heat" } });

  const high = page.getByRole("group", { name: "מאוורר: חדר שינה: מזגן" }).getByRole("button", { name: "גבוה" });
  await high.click();
  await expect(high).toHaveAttribute("aria-pressed", "true");
  await expectCall(page, { domain: "climate", service: "set_fan_mode", data: { entity_id, fan_mode: "high" } });

  await ac.click();
  await expect(ac).toHaveAttribute("aria-checked", "false");
  await expectCall(page, { domain: "climate", service: "turn_off", data: { entity_id } });
});

test("says when the house does not answer", async ({ page }) => {
  await page.request.post(`${FAKE}/__ha/status?code=502`);
  await page.goto("/smart-home");
  await expect(page.getByTestId("ha-off")).toContainText("אין חיבור לבית כרגע");

  // The home screen has no error and no live line for the room.
  await page.goto("/");
  await expect(page.locator(".room-smart-home .room-title")).toHaveText("בית חכם");
  await expect(page.locator(".room-smart-home .room-live")).toHaveCount(0);

  await page.goto("/smart-home");
  await page.request.post(`${FAKE}/__ha/status?code=401`);
  await page.reload();
  await expect(page.getByTestId("ha-off")).toContainText("Home Assistant לא מקבל את הטוקן");
});

test("a failed tap shows an error on the page", async ({ page }) => {
  await page.goto("/smart-home");
  await expect(page.getByTestId("on-now")).toBeVisible();
  await page.request.post(`${FAKE}/__ha/status?code=502`);
  await page.getByRole("button", { name: "אורות ערב", exact: true }).click();
  await expect(page.getByTestId("ha-error")).toContainText("אין חיבור לבית כרגע");
});

test("a slow light: the switch stays where tapped, then says done", async ({ page }) => {
  await page.goto("/smart-home");
  await page.request.post(`${FAKE}/__ha/lag?ms=2000`);
  await openRoom(page, "סלון");
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  const row = page.getByTestId("light").filter({ has: inner });
  await inner.click();
  await expect(row.getByRole("status")).toHaveText(/שולח…|מחכה למכשיר…/);
  // While the bulb is slow, the switch never jumps back.
  for (let i = 0; i < 6; i++) {
    await expect(inner).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(250);
  }
  await expect(row.getByRole("status")).toHaveText("בוצע ✓", { timeout: 6000 });
  await expect(inner).toHaveAttribute("aria-checked", "true");
  await shot(page, "smart-home-done");
  // The line goes back to the light's own state.
  await expect(row.getByRole("status")).toHaveCount(0, { timeout: 5000 });
});

test("a stuck light: says it did not answer, shows the real state, and can try again", async ({ page }) => {
  await page.goto("/smart-home");
  await page.request.post(`${FAKE}/__ha/lag?ms=-1`);
  await openRoom(page, "סלון");
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  const row = page.getByTestId("light").filter({ has: inner });
  await inner.click();
  await expect(row.getByRole("status")).toHaveText("מחכה למכשיר…");
  await expect(row.getByRole("status")).toHaveText("לא הגיב", { timeout: 12_000 });
  await expect(inner).toHaveAttribute("aria-checked", "false");
  await shot(page, "smart-home-no-answer");

  await page.request.post(`${FAKE}/__ha/lag?ms=0`);
  await row.getByRole("button", { name: "שוב" }).click();
  await expect(row.getByRole("status")).toHaveText("בוצע ✓");
  await expect(inner).toHaveAttribute("aria-checked", "true");
});

test("a script says it ran; a tap that could not go says so on its row", async ({ page }) => {
  await page.goto("/smart-home");
  const evening = page.getByRole("button", { name: /^אורות ערב/ });
  await evening.click();
  await expect(evening.getByRole("status")).toHaveText("הופעל ✓");

  await openRoom(page, "סלון");
  await page.request.post(`${FAKE}/__ha/status?code=502`);
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  const row = page.getByTestId("light").filter({ has: inner });
  await inner.click();
  await expect(row.getByRole("status")).toHaveText("לא נשלח");
  await expect(row.getByRole("button", { name: "שוב" })).toBeVisible();
  await expect(page.getByTestId("ha-error")).toContainText("אין חיבור לבית כרגע");
});

test("the API needs a session", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: "http://localhost:3100" });
  const res = await anon.get("/api/smart-home", { maxRedirects: 0 });
  expect([302, 303, 307, 401]).toContain(res.status());
  await anon.dispose();
});
