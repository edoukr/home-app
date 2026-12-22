// A tiny fake Home Assistant for Playwright, served by e2e/fake-riseup.mjs. Test-only.
//   GET  /api/states                      (needs the e2e token)
//   POST /api/services/<domain>/<service> changes the fake states
//   POST /__ha/reset                      back to src/lib/fixtures/ha-states.json, status 200
//   POST /__ha/status?code=502            answer every HA call with this status
//   POST /__ha/lag?ms=1500                devices show a change this late (-1: never, a stuck device)
//   GET  /__ha/calls                      the service calls seen since the last reset
//   GET  /api/history/period/<start>      made-up history of the asked entities (see history())
//   POST /__ha/history?code=404           answer only the history path with this status (a proxy that blocks it)
import { readFileSync } from "node:fs";

const TOKEN = "e2e-token";
const FIXTURE = new URL("../src/lib/fixtures/ha-states.json", import.meta.url);

let states = [];
let calls = [];
let status = 200;
let lag = 0;
let historyStatus = 200;

function reset() {
  states = JSON.parse(readFileSync(FIXTURE, "utf8"));
  calls = [];
  status = 200;
  lag = 0;
  historyStatus = 200;
}
reset();

function readJson(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(data || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

/** The water heater's sensors follow its switch, like the Switcher integration. */
function boiler(s, on, minutes) {
  const base = s.entity_id.slice("switch.".length);
  const sensor = (name) => states.find((x) => x.entity_id === `sensor.${base}_${name}`);
  s.state = on ? "on" : "off";
  if (sensor("power")) sensor("power").state = on ? "2950" : "0";
  if (sensor("shutdown_time")) sensor("shutdown_time").state = on ? new Date(Date.now() + minutes * 60_000).toISOString() : "unknown";
}

function apply(domain, service, data) {
  const s = states.find((x) => x.entity_id === data.entity_id);
  if (!s) return;
  const a = s.attributes;
  if (domain === "switcher_kis" && service === "turn_on_with_timer") boiler(s, true, data.timer_minutes);
  if (domain === "switch" && service === "turn_off") boiler(s, false, 0);
  if (domain === "light" && service === "turn_on") {
    s.state = "on";
    a.brightness = data.brightness_pct ? Math.round((data.brightness_pct / 100) * 255) : (a.brightness ?? 255);
  }
  if (domain === "light" && service === "turn_off") {
    s.state = "off";
    a.brightness = null;
  }
  if (domain === "automation" && service === "turn_on") s.state = "on";
  if (domain === "automation" && service === "turn_off") s.state = "off";
  if (domain === "automation" && service === "trigger") a.last_triggered = new Date().toISOString();
  if (domain === "climate") {
    if (service === "turn_on") s.state = a.last_mode ?? "cool";
    if (service === "turn_off") {
      if (s.state !== "off") a.last_mode = s.state;
      s.state = "off";
    }
    if (service === "set_hvac_mode") s.state = data.hvac_mode;
    if (service === "set_temperature") a.temperature = data.temperature;
    if (service === "set_fan_mode") a.fan_mode = data.fan_mode;
  }
}

/**
 * Made-up history from `start` to `end` for the asked entities, shaped like Home Assistant's:
 * one list per entity, the first row with entity_id. Sensors swing by a degree every 30 minutes,
 * lights go bright at 40% of the range, dimmed at 60%, off at 80%; ACs start cooling half way.
 */
function history(ids, start, end) {
  const at = (f) => new Date(start + (end - start) * f).toISOString();
  const out = [];
  for (const id of ids) {
    const s = states.find((x) => x.entity_id === id);
    if (!s) continue;
    let rows = [];
    if (id.startsWith("sensor.")) {
      const base = Number(s.state);
      if (!Number.isFinite(base)) continue;
      const step = 30 * 60 * 1000;
      for (let t = start, i = 0; t <= end; t += step, i++) {
        rows.push({ state: String(base + (i % 4 === 0 ? 0 : i % 4 === 2 ? 1 : 0.5)), last_changed: new Date(t).toISOString() });
      }
    } else if (id.startsWith("light.")) {
      rows = [
        { state: "off", attributes: {}, last_changed: at(0) },
        { state: "on", attributes: { brightness: 255 }, last_changed: at(0.4) },
        { state: "on", attributes: { brightness: 60 }, last_changed: at(0.4), last_updated: at(0.6) },
        { state: "off", attributes: {}, last_changed: at(0.8) },
      ];
    } else if (id.startsWith("climate.")) {
      rows = [
        { state: "off", attributes: {}, last_changed: at(0) },
        { state: "cool", attributes: { temperature: 24 }, last_changed: at(0.5) },
      ];
    }
    if (rows.length) out.push(rows.map((r, i) => (i === 0 ? { entity_id: id, ...r } : r)));
  }
  return out;
}

/** Handles the request and returns true when it is a Home Assistant path. */
export async function handleHa(req, res, url) {
  const send = (code, body) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/__ha/reset") return reset(), send(200, { ok: true }), true;
  if (url.pathname === "/__ha/status") return (status = Number(url.searchParams.get("code") ?? 200)), send(200, { status }), true;
  if (url.pathname === "/__ha/lag") return (lag = Number(url.searchParams.get("ms") ?? 0)), send(200, { lag }), true;
  if (url.pathname === "/__ha/calls") return send(200, calls), true;
  if (url.pathname === "/__ha/history") return (historyStatus = Number(url.searchParams.get("code") ?? 200)), send(200, { historyStatus }), true;

  const period = url.pathname.match(/^\/api\/history\/period\/(.+)$/);
  if (period) {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { message: "unauthorized" }), true;
    if (status !== 200) return send(status, { message: "fake failure" }), true;
    if (historyStatus !== 200) return send(historyStatus, { message: "fake history failure" }), true;
    const start = Date.parse(decodeURIComponent(period[1]));
    const end = Date.parse(url.searchParams.get("end_time") ?? "");
    const ids = (url.searchParams.get("filter_entity_id") ?? "").split(",");
    return send(200, history(ids, start, end)), true;
  }

  const service = url.pathname.match(/^\/api\/services\/([a-z_]+)\/([a-z_]+)$/);
  if (url.pathname !== "/api/states" && !service) return false;
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { message: "unauthorized" }), true;
  if (status !== 200) return send(status, { message: "fake failure" }), true;
  if (url.pathname === "/api/states") return send(200, states), true;

  const data = await readJson(req);
  calls.push({ domain: service[1], service: service[2], data });
  // Like real bulbs: Home Assistant takes the call at once, the device shows it later (or never).
  if (lag === 0) apply(service[1], service[2], data);
  else if (lag > 0) setTimeout(() => apply(service[1], service[2], data), lag);
  return send(200, []), true;
}
