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

test("reached from סדנה; shows temperatures, scripts, rooms and automations", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "בית חכם", exact: true }).click();
  await expect(page).toHaveURL(/\/smart-home\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "סדנה", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "בית חכם", exact: true })).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByTestId("lights-on")).toHaveText("2 אורות דולקים");
  const temps = page.getByRole("list", { name: "טמפרטורות" }).getByRole("listitem");
  await expect(temps).toHaveText(["סלון17°", "חדר שינה15.5°", "בחוץ13.5°"]);

  await expect(page.locator(".ha-script strong")).toHaveText(["אורות ערב", "ארוחת ערב", "לכבות הכל"]);
  await expect(page.getByRole("button", { name: "ארוחת ערב רץ עכשיו" })).toHaveAttribute("aria-busy", "true");

  for (const room of ["סלון", "מטבח", "חדר שינה", "עוד"]) {
    await expect(page.getByRole("heading", { name: room, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("switch", { name: "סלון: ליד החלון" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("slider", { name: "עוצמה: סלון: ליד החלון" })).toHaveValue("50");
  await expect(page.getByRole("switch", { name: "סלון: מנורה עומדת" })).toBeDisabled();

  const automations = page.getByTestId("automation");
  await expect(automations).toHaveCount(3);
  await expect(automations.nth(1)).toContainText("ארוחת ערב (19:00)");
  await expect(automations.nth(1)).toContainText("רץ לאחרונה: 01/12/2026 19:00");
  await expect(page.getByText("Undo")).toHaveCount(0);

  // The to-do list stays at the bottom.
  await expect(page.getByLabel("משימה חדשה")).toBeVisible();
  await shot(page, "smart-home");
});

test("runs a script", async ({ page }) => {
  await page.goto("/smart-home");
  await page.getByRole("button", { name: "אורות ערב", exact: true }).click();
  await expectCall(page, { domain: "script", service: "turn_on", data: { entity_id: "script.evening_lights" } });
});

test("runs an automation now, and turns one off and on", async ({ page }) => {
  await page.goto("/smart-home");
  const left = "כולם יצאו: האורות כבים";
  await page.getByRole("button", { name: `הרצה עכשיו: ${left}` }).click();
  await expectCall(page, {
    domain: "automation",
    service: "trigger",
    data: { entity_id: "automation.presence_everyone_left_lights_off" },
  });
  await expect(page.getByTestId("automation").nth(2)).toContainText(/רץ לאחרונה: היום \d\d:\d\d/);

  const dinner = page.getByRole("switch", { name: "ארוחת ערב (19:00)" });
  await dinner.click();
  await expect(dinner).toHaveAttribute("aria-checked", "false");
  await expectCall(page, { domain: "automation", service: "turn_off", data: { entity_id: "automation.lights_2_dinner_time_19_00" } });
  await dinner.click();
  await expect(dinner).toHaveAttribute("aria-checked", "true");
});

test("switches a light and sets its brightness", async ({ page }) => {
  await page.goto("/smart-home");
  const inner = page.getByRole("switch", { name: "סלון: פנימית" });
  await inner.click();
  await expect(inner).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("lights-on")).toHaveText("3 אורות דולקים");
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
  await expect(page.getByLabel("משימה חדשה")).toBeVisible();

  await page.request.post(`${FAKE}/__ha/status?code=401`);
  await page.reload();
  await expect(page.getByTestId("ha-off")).toContainText("Home Assistant לא מקבל את הטוקן");
});

test("a failed tap shows an error on the page", async ({ page }) => {
  await page.goto("/smart-home");
  await expect(page.getByTestId("lights-on")).toBeVisible();
  await page.request.post(`${FAKE}/__ha/status?code=502`);
  await page.getByRole("button", { name: "אורות ערב", exact: true }).click();
  await expect(page.getByTestId("ha-error")).toContainText("אין חיבור לבית כרגע");
});

test("the API needs a session", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: "http://localhost:3100" });
  const res = await anon.get("/api/smart-home", { maxRedirects: 0 });
  expect([302, 303, 307, 401]).toContain(res.status());
  await anon.dispose();
});
