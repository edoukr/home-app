/**
 * Builds the house files from a house JSON.
 *   node scripts/house/build.mts [house.json] [outDir]
 * Defaults: private/house/house.json -> private/house/out/
 * Writes: plan.svg, house.glb, house.geojson, signal.json, report.md
 * Use the sample house to try it: node scripts/house/build.mts --sample /tmp/out
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toGeoJSON, toSvg } from "../../src/lib/house/export.ts";
import { toGlb } from "../../src/lib/house/gltf.ts";
import { validateHouse, type House } from "../../src/lib/house/model.ts";
import { recommend, roomSignals } from "../../src/lib/house/recommend.ts";
import { buildReport } from "../../src/lib/house/report.ts";
import { SAMPLE_HOUSE } from "../../src/lib/house/sample-house.ts";
import { fitModel, heatMap } from "../../src/lib/house/signal.ts";

const [input = "private/house/house.json", outDir = "private/house/out"] = process.argv.slice(2);
const house: House = input === "--sample" ? SAMPLE_HOUSE : JSON.parse(readFileSync(input, "utf8"));
const errors = validateHouse(house);
if (errors.length) {
  console.error(`${input} is not valid:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

const model = fitModel(house);
const heat = heatMap(house, model, { cell: 0.2 });
const rooms = roomSignals(house, heat);
const recs = recommend(house, model, heat);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "plan.svg"), toSvg(house, heat, { rooms, recommendations: recs, title: house.name }));
writeFileSync(join(outDir, "plan-devices.svg"), toSvg(house, null, { title: house.name }));
writeFileSync(join(outDir, "house.glb"), toGlb(house, heat, recs));
writeFileSync(join(outDir, "house.geojson"), JSON.stringify(toGeoJSON(house, { rooms }), null, 1));
writeFileSync(join(outDir, "signal.json"), JSON.stringify({ model, rooms, recommendations: recs, heat }, null, 1));
writeFileSync(join(outDir, "report.md"), buildReport(house, model, rooms, recs));

console.log(`model: n=${model.n} p0(bulb)=${model.p0.bulb.toFixed(1)} p0(phone)=${model.p0.phone.toFixed(1)} rmse=${model.rmse.toFixed(1)} dB`);
for (const r of rooms) console.log(`${r.room.padEnd(16)} median ${r.median.toFixed(0)} dBm  min ${r.min.toFixed(0)}  ${r.level}`);
for (const r of recs) console.log(`suggest ${r.kind} in ${r.room} at (${r.position.map((v) => v.toFixed(1)).join(", ")})`);
console.log(`wrote ${outDir}`);
