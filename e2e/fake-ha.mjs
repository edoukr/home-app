// A tiny fake Home Assistant for Playwright, served by e2e/fake-riseup.mjs. Test-only.
//   GET  /api/states                      (needs the e2e token)
//   POST /api/services/<domain>/<service> changes the fake states
//   POST /__ha/reset                      back to src/lib/fixtures/ha-states.json, status 200
//   POST /__ha/status?code=502            answer every HA call with this status
//   POST /__ha/lag?ms=1500                devices show a change this late (-1: never, a stuck device)
//   GET  /__ha/calls                      the service calls seen since the last reset
import { readFileSync } from "node:fs";

const TOKEN = "e2e-token";
const FIXTURE = new URL("../src/lib/fixtures/ha-states.json", import.meta.url);

let states = [];
let calls = [];
let status = 200;
let lag = 0;

function reset() {
  states = JSON.parse(readFileSync(FIXTURE, "utf8"));
  calls = [];
  status = 200;
  lag = 0;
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

function apply(domain, service, data) {
  const s = states.find((x) => x.entity_id === data.entity_id);
  if (!s) return;
  const a = s.attributes;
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
