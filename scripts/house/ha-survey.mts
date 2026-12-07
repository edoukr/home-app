/**
 * Walking survey: phone Wi-Fi signal per spot, from Home Assistant history.
 *   node scripts/house/ha-survey.mts <windows.json> <sensor>
 * windows.json: [{"label":"hall","start":"2026-12-07T18:00:00+02:00","end":"2026-12-07T18:01:00+02:00"}, ...]
 * Home Assistant: HA_URL (e.g. http://homeassistant.local:8123) and HA_TOKEN
 * (a long-lived token, never printed) from the environment.
 * Read-only: uses GET /api/history/period.
 */
import { readFileSync } from "node:fs";
import { windowStats, type HistoryRow, type SurveyWindow } from "../../src/lib/house/survey.ts";

const [file, sensor] = process.argv.slice(2);
const ha = process.env.HA_URL;
const token = process.env.HA_TOKEN;
if (!file || !sensor || !ha || !token) {
  console.error(!file || !sensor ? "usage: node scripts/house/ha-survey.mts <windows.json> <sensor>" : "set HA_URL and HA_TOKEN");
  process.exit(1);
}
const windows: SurveyWindow[] = JSON.parse(readFileSync(file, "utf8"));
const first = windows.map((w) => Date.parse(w.start)).sort((a, b) => a - b)[0];
const last = windows.map((w) => Date.parse(w.end)).sort((a, b) => b - a)[0];
// Start an hour early so the value in force at the first window is included.
const from = new Date(first - 3600_000).toISOString();
const url = `${ha}/api/history/period/${from}?filter_entity_id=${sensor}&end_time=${encodeURIComponent(new Date(last).toISOString())}&minimal_response&no_attributes`;
const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) {
  console.error(`Home Assistant answered ${res.status}`);
  process.exit(1);
}
const data = (await res.json()) as HistoryRow[][];
for (const r of windowStats(data[0] ?? [], windows)) console.log(JSON.stringify(r));
