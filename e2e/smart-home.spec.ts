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

async function expectCall(page: Page, call: Call) {
  await expect.poll(() => calls(page)).toContainEqual(call);
}

const mapRoom = (page: Page, id: string) => page.locator(`[data-room="${id}"]`);
const sheet = (page: Page) => page.getByTestId("room-sheet");

/** Open a room's sheet from the list under the map. */
async function openRoom(page: Page, name: string) {
  await page.getByTestId("room-row").filter({ hasText: new RegExp(`^${name}`) }).click();
  await expect(sheet(page).getByRole("heading", { name, level: 2 })).toBeVisible();
}

/** Hold a room on the map until its sheet opens. */
async function holdRoom(page: Page, id: string) {
  const box = (await mapRoom(page, id).locator("polygon").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

test("its own room from the plan; band, scenes, map and room list", async ({ page }) => {
  await page.goto("/");
  await page.locator(".plan").getByRole("link", { name: /בית חכם/ }).click();
  await expect(page).toHaveURL(/\/smart-home$/);
  await expect(page.getByRole("heading", { name: "בית חכם", level: 1 })).toBeVisible();
  await expect(page.locator(".room-header")).toHaveAttribute("data-paint", "lilac");
  await expect(page.getByTestId("outside-temp")).toHaveText("בחוץ 13.5°");
  await expect(page.getByTestId("room-more")).toBeVisible();

  // Removed: movies button, voice capture, the "on now" list, the old scenes block.
  await expect(page.getByRole("link", { name: "סרטים וסדרות" })).toHaveCount(0);
  await expect(page.getByText("להגיד")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "פועל עכשיו" })).toHaveCount(0);

  await expect(page.getByRole("group", { name: "תרחישים" }).getByRole("button")).toHaveText([
    "אורות חזקים",
    "ארוחת ערב",
    "לילה",
    "לכבות הכל",
    "להדליק הכל",
  ]);

  // Living: one light at 50% -> dimmed. Kitchen and bedroom: lights off. Office: no devices -> plain.
  await expect(mapRoom(page, "living")).toHaveAttribute("data-paint", "dim");
  await expect(mapRoom(page, "kitchen")).toHaveAttribute("data-paint", "off");
  await expect(mapRoom(page, "bedroom")).toHaveAttribute("data-paint", "off");
  await expect(mapRoom(page, "office")).toHaveAttribute("data-paint", "plain");
  // The room's own temperature and humidity (from its AC), whether the AC is on or not.
  await expect(mapRoom(page, "living")).toContainText("17° · 48%");
  await expect(mapRoom(page, "bedroom")).toContainText("15.5°");

  // The list is painted the same way, with a small line.
  const rows = page.getByTestId("room-row");
  await expect(rows.filter({ hasText: /^סלון/ })).toHaveAttribute("data-paint", "dim");
  await expect(rows.filter({ hasText: /^סלון/ })).toContainText("1 מתוך 3 אורות דולקים · מזגן 24°");
  await expect(rows.filter({ hasText: /^סלון/ }).getByTestId("room-climate")).toHaveText("17° · 48%");
  await expect(rows.filter({ hasText: /^מטבח/ }).getByTestId("room-climate")).toHaveCount(0);

  // The internet, from the speed test in Home Assistant.
  await expect(page.getByTestId("internet-row")).toContainText("אינטרנט");
  await expect(page.getByTestId("internet-row")).toContainText("הורדה 482 Mbps · העלאה 95 Mbps");
  await expect(page.getByTestId("internet-row")).toContainText("מהיר מאוד");
  await expect(rows.filter({ hasText: /^מטבח/ })).toContainText("אור כבוי");
  await expect(rows.filter({ hasText: /^עוד/ })).toHaveAttribute("data-paint", "bright");
  await shot(page, "smart-home");
});

test("a room line never breaks inside a part or leaves a lone separator (320px)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/smart-home");
  const parts = page.getByTestId("room-row").filter({ hasText: /^סלון/ }).getByTestId("line-part");
  await expect(parts).toHaveCount(2);
  await expect(parts.first()).toHaveCSS("white-space", "nowrap");
  await expect(parts.first()).toContainText("·");
  await expect(parts.last()).not.toContainText("·");
});

test("a room's sheet and the internet sheet show their readings", async ({ page }) => {
  await page.goto("/smart-home");
  await openRoom(page, "סלון");
  // The readings are their own strip above the devices, not rows among the switches.
  const readings = sheet(page).getByTestId("readings");
  await expect(readings.getByTestId("reading")).toHaveText(["טמפרטורה17°", "לחות48%", "צריכת חשמל450 W"]);
  await expect(sheet(page).locator(".ha-list").getByTestId("reading")).toHaveCount(0);
  await expect(sheet(page).locator(".ha-list").getByTestId("measure")).toHaveCount(0);
  // Units read left to right ("450 W", not "W 450").
  await expect(readings.locator("dd").last()).toHaveAttribute("dir", "ltr");
  await shot(page, "smart-home-readings");
  await page.keyboard.press("Escape");

  // The bedroom AC is off: no power reading, the temperature only.
  await openRoom(page, "חדר שינה");
  await expect(sheet(page).getByTestId("reading")).toHaveText(["טמפרטורה15.5°"]);
  await page.keyboard.press("Escape");

  await page.getByTestId("internet-row").click();
  const net = page.getByTestId("internet-sheet");
  await expect(net.getByRole("heading", { name: "אינטרנט", level: 2 })).toBeVisible();
  await expect(net.getByTestId("measure")).toHaveText([
    "איכותמהיר מאוד",
    "הורדה482 Mbps",
    "העלאה95 Mbps",
    "פינג7 ms",
    /^נבדק\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/,
  ]);
  await shot(page, "smart-home-internet");
});

test("a tap on a room switches all its lights; a tap again switches them off", async ({ page }) => {
  await page.goto("/smart-home");
  await mapRoom(page, "kitchen").click();
  await expectCall(page, { domain: "light", service: "turn_on", data: { entity_id: "light.test_kitchen_dining" } });
  await expect(mapRoom(page, "kitchen")).toHaveAttribute("data-paint", "bright");
  await expect(page.getByTestId("room-row").filter({ hasText: /^מטבח/ })).toHaveAttribute("data-paint", "bright");

  await mapRoom(page, "kitchen").click();
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.test_kitchen_dining" } });
  await expect(mapRoom(page, "kitchen")).toHaveAttribute("data-paint", "off", { timeout: 15_000 });

  // Living has a light on: a tap turns off the ones that answer (the standing lamp is not connected).
  await mapRoom(page, "living").click();
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.test_living_window" } });
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.test_living_internal" } });
  expect((await calls(page)).some((c) => c.data.entity_id === "light.test_living_standing")).toBe(false);
  await expect(mapRoom(page, "living")).toHaveAttribute("data-paint", "off", { timeout: 15_000 });

  // A room with no devices does nothing.
  const before = (await calls(page)).length;
  await mapRoom(page, "office").click();
  await page.waitForTimeout(300);
  expect((await calls(page)).length).toBe(before);
});

test("holding a room opens its sheet: room switch, sliders, AC", async ({ page }) => {
  await page.goto("/smart-home");
  await holdRoom(page, "living");
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole("heading", { name: "סלון", level: 2 })).toBeVisible();
  // The hold did not switch the lights.
  expect(await calls(page)).toEqual([]);

  await expect(sheet(page).getByRole("switch", { name: "סלון: ליד החלון" })).toHaveAttribute("aria-checked", "true");
  await expect(sheet(page).getByRole("slider", { name: "עוצמה: סלון: ליד החלון" })).toHaveValue("50");
  await expect(sheet(page).getByRole("switch", { name: "סלון: מנורה עומדת" })).toBeDisabled();
  await expect(sheet(page).getByRole("switch", { name: "סלון: מזגן" })).toHaveAttribute("aria-checked", "true");
  await shot(page, "smart-home-room");

  // The switch in the title turns the whole room off.
  await sheet(page).getByRole("switch", { name: "כל האורות: סלון" }).click();
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.test_living_window" } });

  await sheet(page).getByRole("button", { name: "סגירה" }).click();
  await expect(sheet(page)).toHaveCount(0);

  // Esc closes it too.
  await openRoom(page, "מטבח");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
});

test("scenes: one tap runs the Home Assistant script; the last one is filled", async ({ page }) => {
  await page.goto("/smart-home");
  const night = page.getByRole("button", { name: "לילה", exact: true });
  await night.click();
  await expect(night).toHaveAttribute("aria-pressed", "true");
  await expectCall(page, {
    domain: "script",
    service: "turn_on",
    data: { entity_id: "script.night_lights", variables: { minutes: 0 } },
  });
  // The app sets no light itself: the script does.
  expect((await calls(page)).filter((c) => c.domain === "light")).toHaveLength(0);

  // Another scene: its own script.
  await page.request.post(`${FAKE}/__ha/reset`);
  await page.getByRole("button", { name: "אורות חזקים" }).click();
  await expect(page.getByRole("button", { name: "אורות חזקים" })).toHaveAttribute("aria-pressed", "true");
  await expect(night).toHaveAttribute("aria-pressed", "false");
  await expectCall(page, {
    domain: "script",
    service: "turn_on",
    data: { entity_id: "script.bright_lights", variables: { minutes: 0 } },
  });

  // It is still the last one after a reload.
  await page.reload();
  await expect(page.getByRole("button", { name: "אורות חזקים" })).toHaveAttribute("aria-pressed", "true");
});

test("the ⋯ sheet: automations, movies link, connection", async ({ page }) => {
  await page.goto("/smart-home");
  await page.getByTestId("room-more").click();
  const more = page.getByTestId("more-sheet");
  await expect(more).toBeVisible();
  await expect(page.getByTestId("ha-conn")).toHaveText("מחובר");

  const automations = page.getByTestId("automation");
  await expect(automations).toHaveCount(3);
  await expect(automations.filter({ hasText: "ארוחת ערב (19:00)" })).toContainText("רץ לאחרונה: 01/12/2026 19:00");

  const dinner = more.getByRole("switch", { name: "ארוחת ערב (19:00)" });
  await expect(dinner).toHaveAttribute("aria-checked", "true");
  await dinner.click();
  await expectCall(page, { domain: "automation", service: "turn_off", data: { entity_id: "automation.lights_2_dinner_time_19_00" } });
  await expect(dinner).toHaveAttribute("aria-checked", "false");
  await dinner.click();
  await expect(dinner).toHaveAttribute("aria-checked", "true");
  await shot(page, "smart-home-more");

  await more.getByRole("link", { name: "סרטים וסדרות" }).click();
  await expect(page).toHaveURL(/\/media/);
});

test("switches a light and sets its brightness", async ({ page }) => {
  await page.goto("/smart-home");
  await openRoom(page, "סלון");
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  await inner.click();
  await expect(inner).toHaveAttribute("aria-checked", "true");
  await expectCall(page, { domain: "light", service: "turn_on", data: { entity_id: "light.test_living_internal" } });

  const slider = page.getByRole("slider", { name: "עוצמה: סלון: פנימית" });
  await slider.fill("30");
  await expectCall(page, {
    domain: "light",
    service: "turn_on",
    data: { entity_id: "light.test_living_internal", brightness_pct: 30 },
  });
  await expect(slider).toHaveValue("30");

  await inner.click();
  await expect(inner).toHaveAttribute("aria-checked", "false");
  await expect(slider).toHaveCount(0);
  await expectCall(page, { domain: "light", service: "turn_off", data: { entity_id: "light.test_living_internal" } });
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
  await temp.getByRole("button", { name: "להעלות מעלה" }).click();
  await expect(temp.locator("output")).toHaveText("26°");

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

test("a failed scene or tap shows an error on the page", async ({ page }) => {
  await page.goto("/smart-home");
  await page.request.post(`${FAKE}/__ha/status?code=502`);
  await page.getByRole("button", { name: "לילה", exact: true }).click();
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

  await page.request.post(`${FAKE}/__ha/lag?ms=0`);
  await row.getByRole("button", { name: "שוב" }).click();
  await expect(row.getByRole("status")).toHaveText("בוצע ✓");
  await expect(inner).toHaveAttribute("aria-checked", "true");
});

test("a tap that could not go says so on its row", async ({ page }) => {
  await page.goto("/smart-home");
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

// ---------- Graphs (/smart-home/graphs): Home Assistant's history, made up by the fake ----------

test("the water heater: its row above the map, on for a timer, and off", async ({ page }) => {
  await page.goto("/smart-home");
  const row = page.getByTestId("boiler-row");
  await expect(row).toContainText("דוד");
  await expect(page.getByTestId("boiler-line")).toHaveText("כבוי");
  await expect(row).toHaveAttribute("data-on", "false");
  // Above the map.
  const rowBox = (await row.boundingBox())!;
  const mapBox = (await page.getByTestId("house-map").boundingBox())!;
  expect(rowBox.y).toBeLessThan(mapBox.y);

  await row.click();
  const heater = page.getByTestId("boiler-sheet");
  await expect(heater.getByRole("heading", { name: "דוד", level: 2 })).toBeVisible();
  await expect(heater.getByTestId("boiler-state")).toContainText("כבוי");
  const timers = heater.getByRole("group", { name: "להדליק ל-" }).getByRole("button");
  await expect(timers).toHaveText(["30 דק׳", "45 דק׳", "60 דק׳"]);
  await expect(heater.getByRole("button", { name: "לכבות" })).toHaveCount(0);
  await expect(heater.getByTestId("reading")).toHaveCount(0);

  await timers.filter({ hasText: "45" }).click();
  await expectCall(page, {
    domain: "switcher_kis",
    service: "turn_on_with_timer",
    data: { entity_id: "switch.switcher_v4_d257", timer_minutes: 45 },
  });
  // A timer closes the sheet, and the house joke says it was set (Edo, 2026-12-22).
  await expect(heater).toHaveCount(0);
  const toast = page.getByTestId("timer-toast");
  await expect(toast).toContainText("כן, שמתי טיימר...");
  await expect(page.getByTestId("boiler-line")).toHaveText(/נכבה ב-\d\d:\d\d · עוד 4[45] דק׳/);
  await shot(page, "smart-home-boiler-timer");
  await toast.getByRole("button", { name: "סגירה" }).click();
  await expect(toast).toHaveCount(0);

  await row.click();
  await expect(heater.getByTestId("boiler-state").locator("strong")).toHaveText("דולק");
  await expect(heater.getByTestId("reading")).toHaveText(["צריכת חשמל2,950 W"]);
  await expect(heater.getByTestId("boiler-state")).toContainText(/נכבה ב-\d\d:\d\d · עוד 4[45] דק׳/);
  await expect(heater.getByRole("heading", { name: "להדליק מחדש ל-" })).toBeVisible();
  await shot(page, "smart-home-boiler");

  await heater.getByRole("button", { name: "לכבות" }).click();
  await expectCall(page, { domain: "switch", service: "turn_off", data: { entity_id: "switch.switcher_v4_d257" } });
  await expect(heater.getByTestId("boiler-state").locator("strong")).toHaveText("כבוי");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("boiler-line")).toHaveText("כבוי");
});

/** Tap a timeline at a fraction of its width (0 = the start of the range, 1 = now). */
async function tapAt(page: Page, track: ReturnType<Page["getByRole"]>, fraction: number) {
  const box = (await track.boundingBox())!;
  await track.click({ position: { x: box.width * fraction, y: box.height / 2 } });
}

test("graphs: from the ⋯ sheet; temperatures, ACs and lights over time; a tap reads a moment", async ({ page }) => {
  await page.goto("/smart-home");
  await page.getByTestId("room-more").click();
  await page.getByTestId("more-sheet").getByRole("link", { name: "גרפים" }).click();
  await expect(page).toHaveURL(/\/smart-home\/graphs/);
  await expect(page.getByRole("heading", { name: "גרפים", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "טווח" }).getByRole("link", { name: "24 שעות" })).toHaveAttribute("aria-current", "page");

  // A chart per kind of reading, the same readings the rooms show (the office thermometer is unavailable).
  await expect(page.getByTestId("line-chart").getByRole("heading")).toHaveText([
    "טמפרטורה",
    "לחות",
    "צריכת חשמל",
    "מהירות אינטרנט",
    "פינג",
  ]);
  const temps = page.getByTestId("line-chart").filter({ has: page.getByRole("heading", { name: "טמפרטורה" }) });
  const series = temps.getByTestId("series");
  await expect(series.locator("strong")).toHaveText(["סלון", "חדר שינה", "בחוץ"]);
  await expect(series.filter({ hasText: "סלון" }).getByTestId("series-value")).toHaveText(/^1[78](\.5)?°$/);
  const speed = page.getByTestId("line-chart").filter({ has: page.getByRole("heading", { name: "מהירות אינטרנט" }) });
  await expect(speed.getByTestId("series").locator("strong")).toHaveText(["הורדה", "העלאה"]);
  await expect(speed.getByTestId("series").first().getByTestId("series-value")).toHaveText(/Mbps$/);
  await expect(page.getByTestId("graphs-when")).toHaveText("עכשיו");
  await shot(page, "smart-home-graphs");

  // The fake AC was off for the first half of the day and has cooled since.
  const livingAc = page.getByRole("img", { name: "סלון לאורך זמן" });
  const acRow = page.getByTestId("timeline").filter({ has: livingAc });
  await tapAt(page, livingAc, 0.25);
  await expect(page.getByTestId("graphs-when")).toContainText(/אתמול|היום/); // a quarter into 24h is yesterday or today, by the hour
  await expect(acRow.getByTestId("timeline-value")).toHaveText("כבוי");
  await tapAt(page, livingAc, 0.75);
  await expect(acRow.getByTestId("timeline-value")).toHaveText("קירור");
  // The same moment shows on the temperature lines.
  await expect(series.filter({ hasText: "סלון" }).getByTestId("series-value")).toHaveText(/°$/);

  // Lights: bright from 40% of the range, dimmed from 60%, off from 80%.
  const lamp = page.getByRole("img", { name: "ליד החלון לאורך זמן" }).first();
  const lampRow = page.getByTestId("timeline").filter({ has: lamp });
  await tapAt(page, lamp, 0.5);
  await expect(lampRow.getByTestId("timeline-value")).toHaveText("דולק");
  await tapAt(page, lamp, 0.7);
  await expect(lampRow.getByTestId("timeline-value")).toHaveText("מעומעם");
  await tapAt(page, lamp, 0.9);
  await expect(lampRow.getByTestId("timeline-value")).toHaveText("כבוי");

  await page.getByRole("button", { name: "חזרה לעכשיו" }).click();
  await expect(page.getByTestId("graphs-when")).toHaveText("עכשיו");
  await expect(lampRow.getByTestId("timeline-value")).toHaveCount(0);

  await page.getByRole("link", { name: "שבוע" }).click();
  await expect(page).toHaveURL(/range=week/);
  await expect(page.getByRole("link", { name: "שבוע" })).toHaveAttribute("aria-current", "page");
  await expect(temps.getByTestId("series")).toHaveCount(3);
});

test("graphs: more presets, and any days from and to", async ({ page }) => {
  await page.goto("/smart-home/graphs");
  const ranges = page.getByRole("navigation", { name: "טווח" });
  await expect(ranges.getByRole("link")).toHaveText(["6 שעות", "24 שעות", "3 ימים", "שבוע", "חודש"]);
  await ranges.getByRole("link", { name: "חודש" }).click();
  await expect(page).toHaveURL(/range=month/);
  await expect(page.getByTestId("line-chart").first()).toBeVisible();

  await page.getByRole("button", { name: "טווח אחר" }).click();
  const form = page.getByRole("form", { name: "טווח אחר" });
  await expect(form.getByTestId("range-start")).toHaveText("היום");
  await expect(form.getByTestId("range-end")).toHaveText("היום");
  // Two days ago, in Israel; the native picker only picks, the text is ours.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(Date.now() - 2 * 86_400_000);
  await form.getByLabel("מ-", { exact: true }).fill(day);
  await expect(form.getByTestId("range-start")).not.toHaveText("היום");
  await shot(page, "smart-home-graphs-range");
  await form.getByRole("button", { name: "הצגה" }).click();
  await expect(page).toHaveURL(new RegExp(`start=${day}&end=\\d{4}-\\d{2}-\\d{2}`));
  await expect(ranges.locator('[aria-current="page"]')).toHaveCount(0);
  // The range runs to today, so it still ends now.
  await expect(page.getByTestId("graphs-when")).toHaveText("עכשיו");
  await expect(page.getByRole("form", { name: "טווח אחר" }).getByTestId("range-start")).not.toHaveText("היום");
  await expect(page.getByTestId("line-chart").first()).toBeVisible();
});

test("graphs: says when Home Assistant gives no history, or does not answer", async ({ page }) => {
  await page.request.post(`${FAKE}/__ha/history?code=404`);
  await page.goto("/smart-home/graphs");
  await expect(page.getByTestId("graphs-off")).toContainText("אין היסטוריה מ-Home Assistant");

  await page.request.post(`${FAKE}/__ha/status?code=502`);
  await page.goto("/smart-home/graphs?range=week");
  await expect(page.getByTestId("graphs-off")).toContainText("אין חיבור לבית כרגע");
});
